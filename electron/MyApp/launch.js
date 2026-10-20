const { spawn } = require('child_process');
const http = require('http');

function checkServer() {
  http.get('http://localhost:5173', (res) => {
    if (res.statusCode === 200) {
      startElectron();
    } else {
      setTimeout(checkServer, 500);
    }
  }).on('error', () => {
    setTimeout(checkServer, 500);
  });
}

function startElectron() {
  const electron = require('electron');
  const child = spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, NODE_ENV: 'development' } });
  child.on('close', () => {
    process.exit();
  });
}

console.log('Waiting for Vite server at http://localhost:5173...');
checkServer();
