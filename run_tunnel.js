import localtunnel from 'localtunnel';
import fs from 'fs';

fs.writeFileSync('tunnel_debug.txt', 'Starting programmatic localtunnel...\n');

async function start() {
  try {
    const tunnel = await localtunnel({ port: 3000 });
    console.log('Tunnel started at:', tunnel.url);
    fs.appendFileSync('tunnel_debug.txt', `STDOUT: your url is: ${tunnel.url}\n`);
    fs.writeFileSync('tunnel_url.txt', `your url is: ${tunnel.url}\n`);

    tunnel.on('close', () => {
      fs.appendFileSync('tunnel_debug.txt', 'Tunnel closed\n');
    });

    tunnel.on('error', (err) => {
      fs.appendFileSync('tunnel_debug.txt', `ERROR: ${err.message}\n`);
    });
  } catch (err) {
    fs.appendFileSync('tunnel_debug.txt', `CATCH ERROR: ${err.message}\n`);
  }
}

start();
