// start.js
import { fork } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const server = fork(path.join(__dirname, 'server.js'), [], { stdio: 'inherit' });
const bot = fork(path.join(__dirname, 'bot.js'), [], { stdio: 'inherit' });

console.log('Server va Bot birga ishga tushdi!');
console.log('Mini App: http://localhost:3000');