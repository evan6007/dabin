# 💂 大兵日記 (dabin) LINE 機器人 💂
> **專為國軍弟兄設計的貼心小助理：退伍倒數 📅、整點報時 🔔、Google 搜尋科普 🔍 與溫柔 AI 大姐姐聊天 🤖**

這是一個專門為 LINE 群組設計的智慧助理機器人，使用 **Node.js** 開發，整合 **Google Gemini 3.5/2.5** 與 **Google 網頁搜尋功能**。

這份教學專門寫給**只有電腦、完全沒有程式背景的「純小白」**。只要跟著以下七個大步驟一步步操作，就能順利把專案跑起來，並上傳到你自己的 GitHub！

---

## 📖 目錄
- [第一步：準備電腦環境 (安裝工具)](#第一步準備電腦環境-安裝工具)
- [第二步：申請與設定 LINE 機器人](#第二步申請與設定-line-機器人)
- [第三步：免費申請 Google Gemini AI 金鑰](#第三步免費申請-google-gemini-ai-金鑰)
- [第四步：申請 ngrok 連線通道](#第四步申請-ngrok-連線通道)
- [第五步：設定設定檔 (.env)](#第五步設定設定檔-env)
- [第六步：啟動你的機器人](#第六步啟動你的機器人)
- [第七步：綁定 LINE Webhook 並開始使用](#第七步綁定-line-webhook-並開始使用)
- [💾 如何將本專案上傳至個人的 GitHub](#💾-如何將本專案上傳至個人的-github)
- [💬 機器人指令與用法說明](#-機器人指令與用法說明)

---

## 🛠️ 第一步：準備電腦環境 (安裝工具)

在你的電腦執行此專案前，需要先下載並安裝兩個基本工具：

1. **安裝 Node.js (執行 JavaScript 的環境)**
   - 前往 [Node.js 官方網站](https://nodejs.org/zh-tw/)。
   - 點擊並下載標示有 **LTS**（長期維護穩定版）的下載按鈕（例如 `20.x` 或 `22.x` 版本）。
   - 下載後打開安裝檔，一路點擊「下一步 (Next)」直到安裝完成。
2. **安裝 Git (上傳 GitHub 用的程式碼管理工具)**
   - 前往 [Git 官方網站](https://git-scm.com/downloads)。
   - 下載適合你電腦作業系統的安裝檔（Windows 選擇 64-bit Git for Windows Setup）。
   - 下載完成後打開安裝檔，全部使用預設選項一路點擊「下一步 (Next / Install)」直到安裝完成。
3. **準備專案資料夾**
   - 如果你是在 GitHub 上下載了這個專案的 ZIP 壓縮檔，請在電腦中解壓縮它（例如解壓到 `D:\dabin` 或桌面的資料夾中）。

---

## ⚙️ 第二步：申請與設定 LINE 機器人

我們要幫你的 LINE 機器人註冊一個專屬的身分，並取得跟程式溝通的金鑰。

### 1. 建立 LINE Developers 帳號
1. 使用電腦瀏覽器前往 [LINE Developers 主頁](https://developers.line.biz/)。
2. 點選右上角的 **Log in**，並使用你**個人的 LINE 帳號**掃碼或輸入帳密登入（這只是用來管理機器人的開發者帳號，不會洩漏你的隱私）。
3. 首次登入若有彈出註冊開發者帳號的確認，直接填寫姓名與 Email 即可建立。

### 2. 建立 Provider (提供者)
1. 進入主控台 (Console) 後，點選 **Create a new provider**（如果以前建立過，直接使用既有的即可）。
2. 在 `Provider name` 欄位中輸入你的名字或公司名（例如：`MyPrivateBots`），並點擊 **Create**。

### 3. 建立 Messaging API Channel (機器人管道)
1. 在剛剛建立的 Provider 下，點選 **Create a Messaging API channel**。
2. 填寫以下必要欄位（其餘可留空）：
   - **Channel name (機器人名稱)**：例如：`大兵日記`（這會是機器人的顯示暱稱）。
   - **Channel description (機器人介紹)**：隨便填寫，例如：`國軍倒數與 AI 大姐姐`。
   - **Category (大分類) 與 Subcategory (次分類)**：隨便選擇一個（例如：個人、社交）。
   - **Email address**：填寫你的電子信箱。
3. 勾選最下方同意 LINE 的服務條款，並點擊 **Create** 建立。

### 4. 取得關鍵金鑰 (請先複製記下來)
在剛剛建好的 Channel 頁面中，我們需要取得兩組金鑰：
* 🔑 **Channel Secret**：
  - 切換到 **Basic settings** 頁籤。
  - 往下滑找到 **Channel secret** 欄位，那一串英數混合的字串就是你的 Secret（例如：`9aa3bfe...`），複製它。
* 🔑 **Channel Access Token**：
  - 切換到 **Messaging API** 頁籤。
  - 往下滑到最底部的 **Channel access token (long-lived)** 欄位。
  - 點擊 **Issue** 按鈕，此時會產生一串非常長的英數字串，這就是你的 Access Token，複製它。

### 5. 開啟加入群組權限
1. 依然在 **Messaging API** 頁籤。
2. 找到 **Allow bot to join group chats** (允許加入群組/三人以上聊天室)。
3. 點選旁邊的 **Edit**，網頁會自動跳轉到 LINE Official Account Manager (官方帳號管理後台)。
4. 在該畫面中，將「允許加入群組或多人聊天室」勾選為 **啟用** (Enabled)，並點擊下方**儲存**。

### 6. 停用自動回應、啟用 Webhook (防範罐頭訊息衝突)
為了防止 LINE 官方預設的機器人自動回覆罐頭簡訊吵到群組：
1. 依然在跳轉後的 **LINE Official Account Manager** 後台（或至 [LINE OA Manager](https://manager.line.me/) 登入進入）。
2. 點選右上方選單的 **設定** (Settings) -> **回應設定** (Response settings)。
3. 調整以下設定值：
   - **回應模式 (Response mode)**：選擇 **聊天機器人 (Bot)**。
   - **主動回應訊息 (Auto-response messages)**：設為 **停用 (Disabled)**（❌ 否則機器人會一直自動傳送預設回覆）。
   - **加入好友時的歡迎訊息 (Greeting messages)**：建議設為 **停用 (Disabled)**，避免跟機器人歡迎詞重複。
   - **Webhook**：設定為 **啟用 (Enabled)**（💡 這是一切運作的關鍵，必須開啟）。

---

## 🤖 第三步：免費申請 Google Gemini AI 金鑰

為了讓大兵機器人有極度溫柔的 AI 聊天與 Google 網頁搜尋功能，我們需要使用 Google 提供的 Gemini 金鑰。

1. 使用瀏覽器前往 [Google AI Studio 平台](https://aistudio.google.com/)。
2. 點選左上角大大的 **Get API key**（取得 API 金鑰）。
3. 點選 **Create API key**（建立 API 金鑰）。
4. 選擇 **Create API key in new project** 或是選取既有專案，系統會自動產生一串以 `AIzaSy...` 開頭的金鑰。
5. 點選 **Copy** 複製此金鑰並記下來。

---

## 🌐 第四步：申請 ngrok 連線通道

因為 LINE 規定 Webhook 必須使用公開的 HTTPS 網址。我們的程式預設整合了 ngrok 服務，可以幫你在家裡的電腦自動產生一個專屬的公網網址，不需要租用雲端伺服器！

1. 前往 [ngrok 官網](https://ngrok.com/)。
2. 註冊一個免費帳號並登入控制台。
3. **取得 Authtoken**：
   - 在左側選單點選 **Your Authtoken**。
   - 點擊 Copy 複製那一長串 Authtoken 金鑰（例如：`2PVy4or...`）。
4. **申請免費固定網址 (Domain)**：
   - 在左側選單點選 **Cloud Edge** -> **Domains**。
   - 點擊 **Create Domain** 按鈕（系統會免費分配給你一個固定域名，例如：`your-name.ngrok-free.app`）。
   - 複製這個網址名稱。

---

## 📝 第五步：設定設定檔 (.env)

現在我們要把上面四個步驟取得的金鑰，填入程式的設定檔中。

1. 打開你的專案資料夾。
2. 找到一個叫做 `.env.example` 的檔案。
3. **重新命名這個檔案**：
   - 將檔名修改為 `.env` （沒錯，前面有一個點，且沒有任何副檔名）。
   - *Windows 提示：如果重新命名時無法儲存，可以先打開 Notepad (記事本) 打開此檔案，填完後點選「另存新檔」，檔名填寫為 `".env"` (包含雙引號)，存檔類型選「所有檔案 (*.*)」存檔。*
4. 使用文字編輯器（如記事本、Notepad++ 或 VS Code）打開 `.env`。
5. 將剛剛複製的各項欄位依序填入等號後方：

```env
# 1. LINE Bot 憑證資訊
LINE_CHANNEL_ACCESS_TOKEN=填入你的 LINE Channel Access Token
LINE_CHANNEL_SECRET=填入你的 LINE Channel Secret

# 2. Google Gemini AI 金鑰
GEMINI_API_KEY=填入你的 Google Gemini API 金鑰 (AIzaSy...)

# 3. 伺服器連接埠 (保持預設的 3000 即可)
PORT=3000

# 4. Ngrok 自動對外通道設定
NGROK_AUTHTOKEN=填入你的 ngrok Authtoken
NGROK_DOMAIN=填入你的 ngrok 固定網址 (例如：xxxx.ngrok-free.app，不要加 https://)
```

填寫完成後，**存檔並關閉檔案**。

---

## 🚀 第六步：啟動你的機器人

到了最令人興奮的啟動時刻了！

1. **在專案資料夾中開啟終端機 (Terminal)**：
   - **Windows 快捷做法**：在檔案總管中打開你的專案資料夾。在視窗最上方、顯示資料夾路徑的「路徑列」上點擊一下，清除原本的路徑，輸入 `cmd` 然後按下 **Enter**。此時會自動開啟一個黑底的命令提示字元視窗，且路徑已經在你的專案資料夾下。
   - **Mac 快捷做法**：打開 Terminal (終端機)，輸入 `cd `（注意後面有空格），然後把專案資料夾拖入終端機視窗中，按下 Enter。
2. **安裝專案所需的套件**：
   - 在打開的終端機視窗中，輸入以下指令並按下 Enter：
     ```bash
     npm install
     ```
   - *等待大約 10-30 秒，系統會下載執行所需的套件，直到看到出現類似 `added xxx packages` 的成功訊息。*
3. **啟動機器人與 ngrok 通道**：
   - 在終端機中，輸入以下啟動指令並按下 Enter：
     ```bash
     npm run dev
     ```
   - 看到終端機輸出以下訊息即代表完全成功：
     ```text
     🤖 Gemini AI 模組初始化成功！
     🚀 LINE 機器人伺服器正在運行，連接埠：3000
     正在連線至 ngrok...
     ==================================================
     ✅ Ngrok 固定通道自動啟動成功！
     🔗 你的公網網址為: https://your-name.ngrok-free.app
     📢 請將 LINE Developer 的 Webhook URL 修改為: https://your-name.ngrok-free.app/callback
     ==================================================
     ```

---

## 🔗 第七步：綁定 LINE Webhook 並開始使用

這是最後一步，讓 LINE 伺服器知道當有人對機器人說話時，應該把訊息送來你的電腦。

1. 回到 [LINE Developers Console](https://developers.line.biz/)，點進你建立的機器人 Channel。
2. 切換到 **Messaging API** 頁籤。
3. 找到 **Webhook URL** 欄位，點選旁邊的 **Edit**。
4. 在輸入框中填入你在第六步終端機看到的 **公網網址加上 `/callback`**，例如：
   `https://your-name.ngrok-free.app/callback` *(注意：必須是 https 開頭，結尾必須有 `/callback`)*
5. 點擊 **Update / Save** 儲存。
6. 點擊該欄位下方的 **Verify** 按鈕進行測試。如果彈出 **Success** 綠色小視窗，恭喜你！連線完全成功！
7. **關鍵注意**：在 Webhook URL 欄位下方，有一個 **Use webhook** 的開關，**務必將它切換為開啟狀態 (綠色 ON)**！

### 🎉 開始體驗！
- 掃描 **Messaging API** 頁面最上方的 QR Code，將機器人加為 LINE 好友，或拉入 LINE 群組中。
- 對著它傳送指令：`現在時間`、`設定退伍 2026-06-18`、`退伍倒數`。
- 在群組中輸入 `機器人 科普一下T4-86輕型消毒器多重`，體驗它的 Google 搜尋與大姐姐貼心長文科普！

---

## 💾 如何將本專案上傳至個人的 GitHub

想跟朋友炫耀或是備份你的專案？請照著以下步驟將專案上傳到你個人的 GitHub 倉庫。
*(不用擔心，因為我們在第一步設定了 `.gitignore`，所以你個人的 `.env` 密鑰不會被公開上傳)*

1. 登入你的 [GitHub 帳號](https://github.com/)。
2. 點選右上角的 **「+」** 號 -> 點選 **New repository**。
3. 填寫設定：
   - **Repository name**：填入 `dabin`。
   - **Public/Private**：建議選擇 **Private** (私有)，或是 Public (公開)。
   - **⚠️ 警告：不要勾選任何「Add a README」、「Add .gitignore」或「Choose a license」**！(因為我們的專案裡已經有了，勾選會導致上傳衝突)。
4. 點選最下方的 **Create repository**。
5. 在你的電腦上，對著剛剛運行機器人的終端機視窗，按下 `Ctrl + C` 並輸入 `y` 停止伺服器。
6. 在該終端機視窗中，依序複製並執行以下 Git 指令：

```bash
# 1. 初始化 Git 本地倉庫
git init

# 2. 將專案的所有檔案（排除 .gitignore 設定的敏感檔案）加入準備清單
git add .

# 3. 提交存檔，命名為首次提交
git commit -m "first commit"

# 4. 將預設分支名稱命名為 main
git branch -M main

# 5. 連結到你剛剛在 GitHub 建立的雲端倉庫 (請將下方網址換成 GitHub 頁面顯示給你的專屬網址)
git remote add origin https://github.com/你的用戶名/dabin.git

# 6. 上傳程式碼到 GitHub
git push -u origin main
```

完成後，刷新你的 GitHub 網頁，你就會看到所有程式碼已經成功上傳，且 README 還會顯示成這份精美的操作說明書！

---

## 💬 機器人指令與用法說明

### 📅 1. 退伍倒數設定
* **設定退伍日期**：
  `設定退伍 YYYY-MM-DD`（例如：`設定退伍 2026-06-18`）
  *機器人會為該群組或個人聊天室儲存專屬的退伍時間點。*
* **查詢倒數**：
  輸入 `退伍倒數`、`!退伍` 或是 `！退伍`
  *機器人會精確顯示距離目標還剩多少小時與分鐘，並顯示當兵進度的百分比。*

### 🔔 2. 整點報時
* **開啟自動報時**：
  輸入 `開啟自動報時`
  *開啟後，機器人每天早上 08:00 到晚上 23:00 的每個整點都會在聊天室傳送貼心時間播報與退伍倒數提醒。*
* **關閉自動報時**：
  輸入 `關閉自動報時`
* **手動報時**：
  輸入 `現在時間` 或 `報時`

### 🤖 3. 貼心溫柔大姐姐聊天 (Gemini AI)
* **1 對 1 聊天**：直接對機器人發送任何文字，它都會用大姐姐的甜美口氣與你對談。
* **群組對談**：在群組中，請在你的句子開頭加上 `@大兵日記`（Tag 它）或是開頭寫 `機器人`、`bot`，它才會跳出來回覆你。
  *例如：`機器人 站哨好無聊喔，來陪我聊聊天`*
* **Google 搜尋科普**：當你問它一些專門知識或即時資訊時，它會自動開啟 Google 搜尋取得最新資訊後整理成詳細的長文科普給你！
  *例如：`機器人 科普一下T4-86輕型消毒器多重`*
