import { createServer, type Server } from 'node:http';
import type { Page } from '@playwright/test';
import { FakeGoogle } from '../unit/fake-google';

export async function onboard(page: Page, name = 'Dr Test Surgeon') {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Full name').fill(name);
  await page.getByLabel('Current hospital or institution').fill('City General Hospital');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Finish' }).click();
  await page.getByRole('heading', { name: new RegExp(name) }).waitFor();
}

export async function go(page: Page, hash: string) {
  await page.evaluate((h) => void (location.hash = h), hash);
}

/** The real Drive script behind a local address, standing in for Google. */
export async function fakeDrive(): Promise<{ url: string; server: Server; google: () => FakeGoogle; setKey: (k: string) => void }> {
  let g = new FakeGoogle('unset');
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (d: Buffer) => parts.push(d));
    req.on('end', () => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Content-Type', 'application/json');
      res.end(req.method === 'POST' ? g.post(Buffer.concat(parts).toString('utf8')) : '{}');
    });
  });
  await new Promise<void>((r) => server.listen(4175, r));
  return { url: 'http://localhost:4175/exec', server, google: () => g, setKey: (k) => void (g = new FakeGoogle(k)) };
}
