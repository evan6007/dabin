import ngrok from '@ngrok/ngrok';
import fs from 'fs';
import dotenv from 'dotenv';

// 載入環境變數
dotenv.config();

const port = process.env.PORT || 3000;
const authtoken = process.env.NGROK_AUTHTOKEN;
const domain = process.env.NGROK_DOMAIN;

if (!authtoken || authtoken === 'your_ngrok_authtoken_here' || authtoken.trim() === '') {
  console.error('❌ 錯誤：請先在 .env 檔案中設定 NGROK_AUTHTOKEN！');
  process.exit(1);
}

if (!domain || domain === 'your_ngrok_domain_here.ngrok-free.app' || domain.trim() === '') {
  console.error('❌ 錯誤：請先在 .env 檔案中設定 NGROK_DOMAIN！');
  process.exit(1);
}

async function start() {
  fs.writeFileSync('tunnel_debug.txt', 'Starting programmatic ngrok...\n');
  try {
    console.log(`正在連線至 ngrok (連接埠: ${port}, 網址: ${domain})...`);
    
    const listener = await ngrok.forward({
      addr: port,
      authtoken: authtoken,
      domain: domain,
    });

    const url = listener.url();
    console.log('==================================================');
    console.log('✅ Ngrok 固定通道啟動成功！');
    console.log('🔗 你的公網網址為:', url);
    console.log('📢 請將 LINE Developer 的 Webhook URL 修改為:', `${url}/callback`);
    console.log('==================================================');

    fs.appendFileSync('tunnel_debug.txt', `STDOUT: your url is: ${url}\n`);
    fs.writeFileSync('tunnel_url.txt', `your url is: ${url}\n`);
  } catch (err) {
    console.error('❌ Ngrok 啟動失敗:', err.message);
    fs.appendFileSync('tunnel_debug.txt', `CATCH ERROR: ${err.message}\n`);
  }
}

start();
