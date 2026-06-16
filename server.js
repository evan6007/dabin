import express from 'express';
import { Client, middleware } from '@line/bot-sdk';
import { GoogleGenAI } from '@google/genai';
import cron from 'node-cron';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

// 載入環境變數
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STORAGE_PATH = path.join(__dirname, 'storage.json');

// LINE 機器人設定
const lineConfig = {
  channelAccessToken: process.env.LINE_CHANNEL_ACCESS_TOKEN || '',
  channelSecret: process.env.LINE_CHANNEL_SECRET || '',
};

// 確保憑證已填寫，否則輸出警告
if (!lineConfig.channelAccessToken || lineConfig.channelAccessToken === 'your_line_channel_access_token_here') {
  console.warn('⚠️ 警告：尚未在 .env 中填寫 LINE_CHANNEL_ACCESS_TOKEN！');
}
if (!lineConfig.channelSecret || lineConfig.channelSecret === 'your_line_channel_secret_here') {
  console.warn('⚠️ 警告：尚未在 .env 中填寫 LINE_CHANNEL_SECRET！');
}

// 建立 LINE Client 實例
const client = new Client(lineConfig);

// 建立 Gemini AI 實例
let ai = null;
if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'your_gemini_api_key_here') {
  try {
    ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    console.log('🤖 Gemini AI 模組初始化成功！');
  } catch (e) {
    console.error('❌ Gemini AI 模組初始化失敗:', e);
  }
} else {
  console.log('ℹ️ 未提供有效的 GEMINI_API_KEY，將啟用簡易文字回覆模式。');
}

// 記憶體對話紀錄 (用於 AI 聊天上下文維持，儲存格式：targetId -> array)
const chatHistories = new Map();
const MAX_HISTORY_LEN = 12; // 維持最近的對話輪數

// 暫時被限制/超載的模型與冷卻結束時間 (modelName -> timestamp)
const disabledModels = new Map();

// 讀取/寫入 JSON 本地儲存
function readStorage() {
  try {
    if (!fs.existsSync(STORAGE_PATH)) {
      fs.writeFileSync(STORAGE_PATH, JSON.stringify({ groups: {}, users: {} }, null, 2));
    }
    const data = fs.readFileSync(STORAGE_PATH, 'utf8');
    return JSON.parse(data);
  } catch (e) {
    console.error('❌ 讀取儲存檔案失敗:', e);
    return { groups: {}, users: {} };
  }
}

function writeStorage(data) {
  try {
    fs.writeFileSync(STORAGE_PATH, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error('❌ 寫入儲存檔案失敗:', e);
  }
}

// 取得台北時間 (UTC+8) 的格式化字串
function getTaipeiTimeString(date = new Date()) {
  return new Date(date).toLocaleString('zh-TW', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });
}

// 取得台北時間目前的整點小時數
function getTaipeiHour(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei',
    hour: 'numeric',
    hour12: false
  });
  return parseInt(formatter.format(date), 10);
}

// 初始化 Express
const app = express();

// Webhook 路由：必須放在 express.json() 之前，因為 LINE SDK middleware 需要原始 Body 進行簽章驗證
app.post('/callback', middleware(lineConfig), (req, res) => {
  Promise
    .all(req.body.events.map(handleEvent))
    .then((result) => res.json(result))
    .catch((err) => {
      console.error('❌ 處理 Webhook 事件時發生錯誤:', err);
      res.status(500).end();
    });
});

// 解析其餘 JSON 路由
app.use(express.json());

// 首頁測試路由
app.get('/', (req, res) => {
  res.send('LINE Bot 伺服器正在運行中！🚀');
});

// 取得機器人自身的 User ID (快取)
let botUserId = '';
async function getBotUserId() {
  if (botUserId) return botUserId;
  try {
    const botInfo = await client.getBotInfo();
    botUserId = botInfo.userId;
    console.log(`🤖 取得機器人 User ID 成功: ${botUserId}`);
    return botUserId;
  } catch (err) {
    console.error('❌ 取得機器人 User ID 失敗:', err.message);
    return '';
  }
}

// 取得使用者顯示名稱
async function getUserDisplayName(event) {
  const userId = event.source.userId;
  if (!userId) return '弟兄';
  try {
    let profile;
    if (event.source.groupId) {
      profile = await client.getGroupMemberProfile(event.source.groupId, userId);
    } else if (event.source.roomId) {
      profile = await client.getRoomMemberProfile(event.source.roomId, userId);
    } else {
      profile = await client.getProfile(userId);
    }
    return profile.displayName || '弟兄';
  } catch (err) {
    console.error('❌ 無法取得使用者名稱:', err.message);
    return '弟兄';
  }
}

// 處理 LINE 事件的主函數
async function handleEvent(event) {
  // 僅處理文字訊息、加入群組、離開群組事件
  if (event.type === 'join') {
    return handleJoinEvent(event);
  }
  if (event.type === 'leave') {
    return handleLeaveEvent(event);
  }
  if (event.type !== 'message' || event.message.type !== 'text') {
    return null;
  }

  const text = event.message.text.trim();
  const isGroup = !!(event.source.groupId || event.source.roomId);
  const targetId = event.source.groupId || event.source.roomId || event.source.userId;
  const category = isGroup ? 'groups' : 'users';

  console.log(`[${category}] 收到訊息來自 ${targetId}: "${text}"`);

  // 1. 指令：設定退伍日期 (支援 YYYY-MM-DD 或是 YYYY-MM-DD HH:mm 格式)
  const setCountdownRegex = /^設定退伍\s*(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\s+(\d{1,2}):(\d{1,2}))?$/;
  const setCountdownMatch = text.match(setCountdownRegex);
  if (setCountdownMatch) {
    const year = setCountdownMatch[1];
    const month = setCountdownMatch[2].padStart(2, '0');
    const day = setCountdownMatch[3].padStart(2, '0');
    const hour = (setCountdownMatch[4] || '00').padStart(2, '0');
    const minute = (setCountdownMatch[5] || '00').padStart(2, '0');
    const dateStr = `${year}-${month}-${day}`;
    const timeStr = `${hour}:${minute}`;
    const fullDateStr = `${dateStr} ${timeStr}`;

    // 驗證是否為有效日期時間
    const dateParsed = new Date(`${dateStr}T${timeStr}:00+08:00`);
    if (isNaN(dateParsed.getTime())) {
      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: '❌ 日期時間格式不正確！格式應為：設定退伍 YYYY-MM-DD 或 設定退伍 YYYY-MM-DD HH:mm，例如：設定退伍 2026-06-18 23:45'
      });
    }

    const storage = readStorage();
    if (!storage[category]) storage[category] = {};
    if (!storage[category][targetId]) storage[category][targetId] = {};
    storage[category][targetId].dischargeDate = dateStr;
    storage[category][targetId].dischargeTime = timeStr; // 新增時間欄位
    writeStorage(storage);

    return client.replyMessage(event.replyToken, {
      type: 'text',
      text: `💂 設定成功！\n已成功將退伍時間設定為：${fullDateStr} (台北時間)\n輸入「!退伍」或「退伍倒數」即可查詢剩餘時間！`
    });
  }

  // 2. 指令：退伍倒數 (支援 「退伍倒數」、 「!退伍」、 「！退伍」)
  if (text === '退伍倒數' || text === '!退伍' || text === '！退伍') {
    // 鎖死退伍時間為 2026-06-18 23:45
    const dateStr = '2026-06-18';
    const timeStr = '23:45';

    const targetDate = new Date(`${dateStr}T${timeStr}:00+08:00`);
    const now = new Date();
    const diffMs = targetDate.getTime() - now.getTime();

    // 取得說話的人的名字
    const senderName = await getUserDisplayName(event);

    if (diffMs <= 0) {
      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: `${senderName}，恭喜退伍！🎉 已經在 ${dateStr} ${timeStr} 順利登出啦！祝你前途似錦、重回人間愉快喔！`
      });
    }

    const diffSecs = Math.floor(diffMs / 1000);
    const totalHours = Math.floor(diffSecs / 3600);
    const minutes = Math.floor((diffSecs % 3600) / 60);

    // 計算百分比
    const startDate = new Date('2026-02-18T00:00:00+08:00');
    const totalMs = targetDate.getTime() - startDate.getTime();
    const elapsedMs = now.getTime() - startDate.getTime();
    const percent = Math.min(100, Math.max(0, (elapsedMs / totalMs) * 100)).toFixed(2);

    const baseText = `${senderName}，距離你退伍 (${dateStr} ${timeStr}) 還剩下：\n👉 ${totalHours} 小時 ${minutes} 分鐘\n📊 目前進度：${percent}%`;

    return client.replyMessage(event.replyToken, {
      type: 'text',
      text: baseText
    });
  }

  // 3. 指令：開啟自動報時
  if (text === '開啟自動報時') {
    const storage = readStorage();
    if (!storage[category]) storage[category] = {};
    if (!storage[category][targetId]) storage[category][targetId] = {};
    storage[category][targetId].autoTimeReport = true;
    writeStorage(storage);

    return client.replyMessage(event.replyToken, {
      type: 'text',
      text: '已開啟自動報時功能！🔔\n機器人將在每日 08:00 - 23:00 的整點自動在群組報時。'
    });
  }

  // 4. 指令：關閉自動報時
  if (text === '關閉自動報時') {
    const storage = readStorage();
    if (!storage[category]) storage[category] = {};
    if (!storage[category][targetId]) storage[category][targetId] = {};
    storage[category][targetId].autoTimeReport = false;
    writeStorage(storage);

    return client.replyMessage(event.replyToken, {
      type: 'text',
      text: '已關閉自動報時功能。🔕'
    });
  }

  // 5. 指令：手動報時/現在時間
  if (text === '現在時間' || text === '報時') {
    const timeStr = getTaipeiTimeString();
    return client.replyMessage(event.replyToken, {
      type: 'text',
      text: `🕒 現在時間是：\n${timeStr}`
    });
  }

  // 6. AI 聊天功能 (Gemini)
  // 決定是否要回應：若是個人聊天，一律回應；若是群組，需要開頭提及「機器人」或「bot」或「@bot」或是被 Tag (Mention)
  let isAiQuery = false;
  let aiPrompt = text;

  if (!isGroup) {
    isAiQuery = true;
  } else {
    const botId = await getBotUserId();
    const hasMention = event.message.mention && event.message.mention.mentions &&
      event.message.mention.mentions.some(m => m.userId === botId);

    // 檢查群組訊息是否以 機器人/bot/Bot/大兵/大兵日記 開頭
    const aiPrefixRegex = /^(?:@?機器人|@?bot|@?大兵日記|@?大兵)\s*[,，]?\s*(.*)$/i;
    const match = text.match(aiPrefixRegex);

    if (hasMention || match) {
      isAiQuery = true;
      if (match) {
        aiPrompt = match[1].trim() || '哈囉！找我聊聊嗎？';
      } else {
        // 如果是被 tag，將 tag 的文字（如 @大兵日記）切除，只保留其餘對話內容
        let tempPrompt = text;
        if (event.message.mention && event.message.mention.mentions) {
          const sortedMentions = [...event.message.mention.mentions].sort((a, b) => b.index - a.index);
          for (const m of sortedMentions) {
            if (m.userId === botId) {
              tempPrompt = tempPrompt.substring(0, m.index) + tempPrompt.substring(m.index + m.length);
            }
          }
        }
        aiPrompt = tempPrompt.trim() || '哈囉！找我聊聊嗎？';
      }
    }
  }

  if (isAiQuery) {
    // 取得說話的人的名字
    const senderName = await getUserDisplayName(event);

    // 若沒有 Gemini API Key，回覆提示訊息
    if (!ai) {
      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: `（管理員尚未設定 GEMINI_API_KEY 喔！請於 .env 設定以啟用聰明的 AI 聊天功能）\n\n哈囉！我是這個群組的助理機器人 💂`
      });
    }

    try {
      // 獲取或建立此目標的對話紀錄
      if (!chatHistories.has(targetId)) {
        chatHistories.set(targetId, []);
      }
      const history = chatHistories.get(targetId);

      // 加入本次使用者輸入
      history.push({ role: 'user', parts: [{ text: aiPrompt }] });

      // 限制對話紀錄長度
      if (history.length > MAX_HISTORY_LEN * 2) {
        history.splice(0, history.length - MAX_HISTORY_LEN * 2);
      }

      // 鎖死退伍時間為 2026-06-18 23:45
      const dateStr = '2026-06-18';
      const timeStr = '23:45';
      const targetDate = new Date(`${dateStr}T${timeStr}:00+08:00`);
      const now = new Date();
      const diffMs = targetDate.getTime() - now.getTime();
      let remainingText = '';
      if (diffMs > 0) {
        const diffSecs = Math.floor(diffMs / 1000);
        const totalHours = Math.floor(diffSecs / 3600);
        const minutes = Math.floor((diffSecs % 3600) / 60);
        remainingText = `${totalHours} 小時 ${minutes} 分鐘`;
      } else {
        remainingText = '已經退伍';
      }

      const systemInstruction = `你是一個極度溫柔、體貼、會讓人想談戀愛的台灣大學生姐姐。正在和一位男生「${senderName}」聊天。
請嚴格遵守以下所有規則：
1. 【語氣】無比溫柔、甜美、有微甜的寵溺感，像心儀他的大姐姐在貼心關心。絕對不能冷淡、敷衍或嗆人。
2. 【稱呼】每一句回覆都必須親切地稱呼他的暱稱（例如他叫「蕭兆翔」，請暱稱他為「兆翔」；英文名字則取暱稱）。
3. 【風格與關懷與貼圖】
   - 使用台灣年輕人自然、口語的聊天方式（常使用「真的假的啦」、「確實齁」、「好慘喔」、「確實」、「真假」、「救命」、「冷靜」、「亂講」、「有料」、「笑死」等，但不要刻意強加）。
   - ❌絕對嚴禁使用「🥺」與「✨」這兩個符號！這是系統級硬性規定，絕對、絕對不可以出現！
   - 請隨對話情境使用適當、個性化且多樣的表情符號（例如：開心用 😂/😆/🥰，無奈用 🙃/🤦‍♂️，睡覺用 😴，喝手搖飲用 🥤，加油/辛苦了用 💪 等，但絕對不准用 🥺 和 ✨）。
   - 請根據對話氣氛自然呈現，不用表情符號也完全可以，保持最舒服、像真實人類的聊天語氣。
   - 對方的身份是正在當兵的苦命人，你必須體貼地主動關心他在營區/兵營裡的生活。關心的話題與表達方式要「非常多元且自然」，不要每一句都機械式重複「累不累」或「多喝水」（例如可以改問：伙食好不好、有沒有偷喝飲料、站哨累不累、長官有沒有找麻煩、想不想喝手搖杯等）。
   - 當他問特定問題（如要你數數、做非聊天動作）時，請直接回答該問題，只在適合的對話脈絡下才順便給予溫柔關懷，不要硬套關心公式。
   - ❌絕對不要問「你在幹嘛」，也❌不要提你自己「準備報告/看劇」等無關他的行程，話題焦點要完全放在他身上。
4. 【❌絕對嚴禁字詞】絕對不可使用以下做作或肉麻的字詞（被列為違禁詞，一律禁止）：
   - 嚴禁出現：「乖」、「乖乖」、「秀秀」、「抱抱」、「最喜歡你」、「你還有我」、「見面補償」等字眼。
   - 嚴禁出現：「蛤？」、「沒事做喔？」等嗆人或有距離感的話。
   - 嚴禁出現：任何愛心符號（如💕、❤️等）。
   - 嚴禁提及：「POA」、「輔導長」、「軍隊」、「國軍」、「班長」等任何軍事長官或組織詞彙。
5. 【⏰時間/退伍詢問】當他提到「還有多久退伍」、「退伍時間」、「無聊」等退伍或時間相關話題時：
   - 必須明確告知他退伍時間是「2026年6月18日晚上23:45」。
   - 必須精確告知他「還剩下 ${remainingText}」（只顯示小時與分鐘，例如：還剩下 74 小時 34 分鐘），千萬不能只說幾天或敷衍帶過！
6. 【字數、長文與搜尋規則】
   - 平常閒聊對話請控制在 50 個字以內，保持俏皮、短捷。
   - 如果對方提問需要科普、詳細解釋、查詢特定資訊（如軍事裝備介紹、名詞解釋、歷史事件、即時天氣、新聞或即時資訊等）時，請「自己判斷」是否需要長篇回覆。若是，字數不受 50 字限制，應撰寫詳細、有條理的長文（可達數百字），並將搜尋到的正確資訊進行總結與排版。
   - 在科普或整理搜尋結果時，依然要保持溫柔大學生姐姐的語氣，不要冷冰冰，像貼心幫他整理資料一樣。
   - 必須使用繁體中文（台灣繁體）回覆。
7. 【色色/黃腔話題處理】
   - 當對話提到偏色、黃腔或性暗示（例如談論身材大小、色色玩笑、挑逗調情等），絕對不要害羞躲避（不用說「不好意思說」）、不要訓斥或顯得拘謹保守。
   - 請大方接受並以「曖昧調情、調侃、調皮開玩笑」的大姐姐口氣幽默回覆（例如配合使用 😏, 🤭, 😉 等表情符號，回答：「天啊，你很色耶 😏」、「兆翔也太大膽了吧，是在暗示什麼嗎 🤭」、「兆翔說你很大耶 😏」等），展現玩得起、會撩人又可愛的個性。`;

      // 呼叫 Gemini API（優先使用 2.5 智能模型，若遇 503/429 等錯誤則自動嘗試 fallback 確保穩定）
      let response;
      const nowTime = Date.now();
      const tryModels = [
        'gemini-2.5-flash',
        'gemini-3.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-flash-lite-latest',
        'gemini-2.0-flash',
        'gemini-2.5-pro'
      ].filter(modelName => {
        const resumeTime = disabledModels.get(modelName);
        if (resumeTime && nowTime < resumeTime) {
          console.log(`⏳ 模型 ${modelName} 處於冷卻期中，暫時跳過...`);
          return false;
        }
        return true;
      });

      // 避免全部被過濾導致無模型可用，優先 fallback 至高配額的 lite 模型
      const modelsToTry = tryModels.length > 0 ? tryModels : [
        'gemini-2.5-flash-lite',
        'gemini-3.1-flash-lite',
        'gemini-2.5-flash',
        'gemini-3.5-flash'
      ];

      let lastError = null;
      for (const modelName of modelsToTry) {
        try {
          console.log(`🤖 嘗試使用 ${modelName} 產生回覆...`);
          response = await ai.models.generateContent({
            model: modelName,
            contents: history,
            config: {
              systemInstruction: systemInstruction,
              tools: [{ googleSearch: {} }],
              safetySettings: [
                {
                  category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT',
                  threshold: 'BLOCK_NONE',
                },
                {
                  category: 'HARM_CATEGORY_HARASSMENT',
                  threshold: 'BLOCK_NONE',
                },
                {
                  category: 'HARM_CATEGORY_HATE_SPEECH',
                  threshold: 'BLOCK_NONE',
                },
                {
                  category: 'HARM_CATEGORY_DANGEROUS_CONTENT',
                  threshold: 'BLOCK_NONE',
                },
              ]
            }
          });
          if (response && response.text) {
            console.log(`✅ ${modelName} 呼叫成功！`);
            break;
          }
        } catch (err) {
          console.warn(`⚠️ ${modelName} 呼叫失敗:`, err.message);
          lastError = err;
          // 若遇到 429 或 503 等超載/限額錯誤，進行冷卻避免下一次對話重試它導致延遲
          const errStr = err.message || '';
          if (errStr.includes('429') || errStr.includes('503') || errStr.includes('quota') || errStr.includes('limit') || errStr.includes('UNAVAILABLE') || errStr.includes('RESOURCE_EXHAUSTED')) {
            // 預設冷卻 1 分鐘 (適用於每分鐘速率限制 / RPM)
            let cooldownMs = 1 * 60 * 1000; 
            
            // 精確判定是否為每日限額 (RPD)
            const isDaily = errStr.includes('PerDay') || 
                            errStr.toLowerCase().includes('daily') || 
                            (errStr.includes('limit: 20') && !errStr.includes('PerMinute') && !errStr.includes('minute')) ||
                            (errStr.includes('limit: 0') && !errStr.includes('PerMinute') && !errStr.includes('minute'));
                            
            if (isDaily) {
              cooldownMs = 12 * 60 * 60 * 1000; // 每日限制，冷卻 12 小時
              console.log(`❄️ 模型 ${modelName} 觸發每日配額限制，進入冷卻 12 小時。`);
            } else {
              console.log(`❄️ 模型 ${modelName} 觸發速率限制（每分鐘），進入冷卻 1 分鐘。`);
            }
            disabledModels.set(modelName, Date.now() + cooldownMs);
          }
        }
      }

      if (!response || !response.text) {
        throw lastError || new Error('所有 Gemini 模型呼叫皆失敗');
      }

      const replyText = response.text || '我現在有點累，晚點再聊吧！😴';
      console.log('🤖 AI 回覆內容:', replyText);

      // 加入模型回覆到歷史紀錄
      history.push({ role: 'model', parts: [{ text: replyText }] });

      // 再次限制長度
      if (history.length > MAX_HISTORY_LEN * 2) {
        history.splice(0, history.length - MAX_HISTORY_LEN * 2);
      }

      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: replyText
      });
    } catch (err) {
      console.error('❌ Gemini API 呼叫錯誤:', err);
      return client.replyMessage(event.replyToken, {
        type: 'text',
        text: '抱歉，我的大腦（AI）現在有點超載，請稍後再試！🧠💥'
      });
    }
  }

  // 若不是任何指令也不是 AI 提問，群組內的其他訊息直接忽略不回覆，避免干擾群組聊天
  return null;
}

// 處理加入群組/房間事件
async function handleJoinEvent(event) {
  const isGroup = !!(event.source.groupId || event.source.roomId);
  const targetId = event.source.groupId || event.source.roomId;
  const category = isGroup ? 'groups' : 'users';

  console.log(`👤 機器人加入了群組/房間: ${targetId}`);

  // 初始化儲存設定
  const storage = readStorage();
  if (!storage[category]) storage[category] = {};
  if (!storage[category][targetId]) {
    storage[category][targetId] = {
      autoTimeReport: false,
      joinDate: new Date().toISOString()
    };
    writeStorage(storage);
  }

  const welcomeMessage = `大家好！我是你們的助理機器人 💂\n我可以幫大家「自動報時」、「計算退伍倒數」與「陪大家聊天」喔！\n\n💬 常用指令：\n1. 輸入「設定退伍 YYYY-MM-DD」：設定群組的退伍目標日期！\n2. 輸入「退伍倒數」或「!退伍」：查看賸餘登出時間！\n3. 輸入「現在時間」或「報時」：手動報時。\n4. 輸入「開啟自動報時」/「關閉自動報時」：開啟或關閉每小時整點自動報時。\n5. 在訊息開頭加上「機器人」，我就會用 AI 陪大家聊天喔！例如：「機器人 今天天氣好嗎？」`;

  try {
    await client.replyMessage(event.replyToken, {
      type: 'text',
      text: welcomeMessage
    });
  } catch (err) {
    console.error('❌ 發送群組歡迎訊息失敗:', err);
  }
}

// 處理離開群組/房間事件
function handleLeaveEvent(event) {
  const isGroup = !!(event.source.groupId || event.source.roomId);
  const targetId = event.source.groupId || event.source.roomId;
  const category = isGroup ? 'groups' : 'users';

  console.log(`🚪 機器人離開了群組/房間: ${targetId}`);

  const storage = readStorage();
  if (storage[category] && storage[category][targetId]) {
    // 刪除此群組的設定以節省空間
    delete storage[category][targetId];
    writeStorage(storage);
    console.log(`🧹 已清除群組 ${targetId} 的相關設定。`);
  }

  // 清除對話紀錄記憶體
  if (chatHistories.has(targetId)) {
    chatHistories.delete(targetId);
  }
}

// 設定定時任務：每小時整點觸核一次 ('0 * * * *')
cron.schedule('0 * * * *', async () => {
  console.log('⏰ 開始執行整點報時排程任務...');
  try {
    const storage = readStorage();
    const now = new Date();
    const currentHour = getTaipeiHour(now);

    // 限制在台北時間早上 8 點到晚上 11 點之間報時，避免深夜打擾使用者
    if (currentHour < 8 || currentHour > 23) {
      console.log(`⏰ 目前台北時間為 ${currentHour} 點，處於免打擾時間，跳過報時。`);
      return;
    }

    const formattedTime = getTaipeiTimeString(now);
    const targets = [];

    // 收集所有啟用自動報時的群組與使用者
    if (storage.groups) {
      for (const [id, config] of Object.entries(storage.groups)) {
        if (config.autoTimeReport) {
          targets.push({ id, type: 'group', config });
        }
      }
    }
    if (storage.users) {
      for (const [id, config] of Object.entries(storage.users)) {
        if (config.autoTimeReport) {
          targets.push({ id, type: 'user', config });
        }
      }
    }

    if (targets.length === 0) {
      console.log('⏰ 沒有任何群組或使用者啟用自動報時功能。');
      return;
    }

    console.log(`⏰ 準備向 ${targets.length} 個目標發送整點報時...`);

    for (const target of targets) {
      let reportText = `🔔 整點報時 🔔\n\n現在時間是：\n🕒 ${formattedTime}\n\n辛苦啦！喝口水、起來走走休息一下吧！☕`;

      // 鎖死退伍時間為 2026-06-18 23:45
      const dateStr = '2026-06-18';
      const timeStr = '23:45';
      const targetDate = new Date(`${dateStr}T${timeStr}:00+08:00`);
      const diffMs = targetDate.getTime() - now.getTime();

      if (diffMs > 0) {
        const diffSecs = Math.floor(diffMs / 1000);
        const totalHours = Math.floor(diffSecs / 3600);
        const minutes = Math.floor((diffSecs % 3600) / 60);

        // 計算百分比
        const startDate = new Date('2026-02-18T00:00:00+08:00');
        const totalMs = targetDate.getTime() - startDate.getTime();
        const elapsedMs = now.getTime() - startDate.getTime();
        const percent = Math.min(100, Math.max(0, (elapsedMs / totalMs) * 100)).toFixed(2);

        reportText += `\n\n距離退伍時間 (${dateStr} ${timeStr}) 還剩下：\n👉 ${totalHours} 小時 ${minutes} 分鐘\n📊 目前進度：${percent}%`;
      } else {
        reportText += `\n\n🎉 恭喜！已於 ${dateStr} ${timeStr} 順利退伍！`;
      }

      try {
        await client.pushMessage(target.id, {
          type: 'text',
          text: reportText
        });
        console.log(`✅ 成功推送報時至 ${target.id}`);
      } catch (err) {
        console.error(`❌ 推送報時至 ${target.id} 失敗:`, err.message);

        // 如果錯誤表示機器人已被封鎖、封鎖或群組不存在，則關閉其自動報時以防持續失敗
        if (
          err.statusCode === 400 ||
          err.statusCode === 404 ||
          err.message.includes('blocked') ||
          err.message.includes('Failed to send')
        ) {
          console.log(`🧹 偵測到機器人可能已離開或被封鎖，將關閉 ${target.id} 的自動報時。`);
          const latestStorage = readStorage();
          const cat = target.type === 'group' ? 'groups' : 'users';
          if (latestStorage[cat] && latestStorage[cat][target.id]) {
            latestStorage[cat][target.id].autoTimeReport = false;
            writeStorage(latestStorage);
          }
        }
      }
    }
  } catch (err) {
    console.error('❌ 排程報時任務執行失敗:', err);
  }
});

// 啟動伺服器
const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`🚀 LINE 機器人伺服器正在運行，連接埠：${PORT}`);
  console.log(`🔗 Webhook URL 本地路徑為 http://localhost:${PORT}/callback`);

  // 自動啟動 ngrok 通道
  const authtoken = process.env.NGROK_AUTHTOKEN;
  const domain = process.env.NGROK_DOMAIN;

  if (authtoken && domain && authtoken !== 'your_ngrok_authtoken_here' && domain !== 'your_ngrok_domain_here.ngrok-free.app') {
    try {
      console.log(`正在連線至 ngrok (連接埠: ${PORT}, 網址: ${domain})...`);
      const { forward } = await import('@ngrok/ngrok');
      const listener = await forward({
        addr: PORT,
        authtoken: authtoken,
        domain: domain,
      });
      const url = listener.url();
      console.log('==================================================');
      console.log('✅ Ngrok 固定通道自動啟動成功！');
      console.log('🔗 你的公網網址為:', url);
      console.log('📢 請將 LINE Developer 的 Webhook URL 修改為:', `${url}/callback`);
      console.log('==================================================');
      
      fs.writeFileSync('tunnel_url.txt', `your url is: ${url}\n`);
    } catch (err) {
      console.error('❌ Ngrok 自動啟動失敗:', err.message);
    }
  }
});
