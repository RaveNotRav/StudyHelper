const { spawn } = require('child_process');
const http = require('http');

const DEV_URL = 'http://localhost:5173';
const STARTUP_TIMEOUT_MS = 30000;
const RETRY_DELAY_MS = 500;

const startedAt = Date.now();
let announced = false;

function startElectron() {
  const electron = require('electron');
  const child = spawn(electron, ['.'], {
    stdio: 'inherit',
    env: { ...process.env, NODE_ENV: 'development' },
  });

  child.on('error', (error) => {
    console.error('Failed to start Electron:', error.message);
    process.exit(1);
  });

  child.on('close', (code) => {
    process.exit(code ?? 0);
  });
}

function checkServer() {
  if (Date.now() - startedAt > STARTUP_TIMEOUT_MS) {
    console.error(`Vite did not start at ${DEV_URL} within ${STARTUP_TIMEOUT_MS / 1000}s.`);
    process.exit(1);
  }

  if (!announced) {
    console.log(`Waiting for Vite server at ${DEV_URL}...`);
    announced = true;
  }

  const request = http.get(DEV_URL, (response) => {
    response.resume();
    if (response.statusCode === 200) {
      console.log('Vite is ready, starting Electron...');
      startElectron();
    } else {
      setTimeout(checkServer, RETRY_DELAY_MS);
    }
  });

  request.setTimeout(1000, () => request.destroy());
  request.on('error', () => {
    setTimeout(checkServer, RETRY_DELAY_MS);
  });
}

checkServer();
