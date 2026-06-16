import { spawn } from 'child_process';
import fs from 'fs';

fs.writeFileSync('ssh_tunnel_debug.txt', 'Starting SSH tunnel...\n');

function startTunnel() {
  console.log('Spawning SSH tunnel...');
  fs.appendFileSync('ssh_tunnel_debug.txt', `[${new Date().toISOString()}] Spawning SSH tunnel...\n`);

  const ssh = spawn('ssh', [
    '-o', 'StrictHostKeyChecking=no',
    '-o', 'ServerAliveInterval=30',
    '-o', 'ServerAliveCountMax=3',
    '-R', '80:localhost:3000',
    'nokey@localhost.run'
  ]);

  ssh.stdout.on('data', (data) => {
    const output = data.toString();
    console.log(output);
    fs.appendFileSync('ssh_tunnel_debug.txt', 'STDOUT: ' + output + '\n');
    if (output.includes('.lhr.life') || output.includes('.lhr.rocks')) {
      fs.writeFileSync('tunnel_url.txt', output);
    }
  });

  ssh.stderr.on('data', (data) => {
    const errOutput = data.toString();
    console.error(errOutput);
    fs.appendFileSync('ssh_tunnel_debug.txt', 'STDERR: ' + errOutput + '\n');
  });

  ssh.on('close', (code) => {
    console.log(`SSH tunnel exited with code ${code}. Reconnecting in 5 seconds...`);
    fs.appendFileSync('ssh_tunnel_debug.txt', `[${new Date().toISOString()}] Exited with code ${code}. Reconnecting in 5s...\n`);
    setTimeout(startTunnel, 5000);
  });

  ssh.on('error', (err) => {
    console.error('SSH process error:', err);
    fs.appendFileSync('ssh_tunnel_debug.txt', `ERROR: ${err.message}\n`);
  });
}

startTunnel();
