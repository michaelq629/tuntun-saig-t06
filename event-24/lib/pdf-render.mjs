import { spawn } from 'node:child_process';

const RENDER_TIMEOUT_MS = 20_000;

function run(command, args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    const chunks = [];
    const errors = [];
    const timer = setTimeout(() => child.kill('SIGKILL'), RENDER_TIMEOUT_MS);
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.stderr.on('data', (chunk) => errors.push(chunk));
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(chunks));
      else reject(new Error(`${command} exited with ${code}: ${Buffer.concat(errors).toString().slice(0, 200)}`));
    });
    child.stdin.on('error', reject);
    child.stdin.end(input);
  });
}

export function renderPng(pdfBytes, dpi, { page = 1 } = {}) {
  return run('pdftoppm', ['-r', String(dpi), '-f', String(page), '-l', String(page), '-png', '-'], Buffer.from(pdfBytes));
}

export async function extractText(pdfBytes) {
  return (await run('pdftotext', ['-layout', '-', '-'], Buffer.from(pdfBytes))).toString('utf8');
}
