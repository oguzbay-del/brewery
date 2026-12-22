import { describe, expect, it } from 'vitest';
import { isSafeRedirect } from './redirect';

describe('isSafeRedirect', () => {
  it.each([
    'https://agent.example/cb?code=1',
    'http://localhost:4000/cb',
    'http://127.0.0.1/cb',
    'http://[::1]:9/cb',
    'com.example.app:/cb?code=1',
    'cursor://anysphere.cursor-mcp/oauth/callback',
  ])('accepts %s', (url) => {
    expect(isSafeRedirect(url)).toBe(true);
  });

  it.each([
    'javascript:alert(1)',
    ' JavaScript:alert(1)',
    'data:text/html,x',
    'vbscript:x',
    'blob:https://agent.example/1',
    'file:///etc/passwd',
    'about:blank',
    'ftp://agent.example/',
    'wss://agent.example/',
    'http://agent.example/cb',
    'http://localhost.agent.example/cb',
    'https://user:pw@agent.example/cb',
    '/relative',
    '',
  ])('refuses %s', (url) => {
    expect(isSafeRedirect(url)).toBe(false);
  });
});
