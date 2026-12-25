// Keep the non-extractable key in memory. Only the sealed envelope is persisted.
const Vault = (() => {
  'use strict';

  const header = Object.freeze({
    locked: true, vaultVersion: 1, algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256', iterations: 600000
  });
  const utf8 = new TextEncoder();
  const additionalData = utf8.encode('chagok:personal-ledger:v1');
  const limit = 16 * 1024 * 1024;
  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const random = length => crypto.getRandomValues(new Uint8Array(length));
  const params = iv => ({name: 'AES-GCM', iv, additionalData, tagLength: 128});

  function encode(bytes) {
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 8192) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
    }
    return btoa(chunks.join(''));
  }

  function invalid() {
    throw new Error('잠금 파일의 형식이 올바르지 않습니다.');
  }

  function decode(value, min, max = min) {
    if (typeof value !== 'string' || value.length % 4 ||
        value.length > 4 * Math.ceil(max / 3)) invalid();
    let binary;
    try { binary = atob(value); } catch { invalid(); }
    if (binary.length < min || binary.length > max || btoa(binary) !== value) invalid();
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  async function derive(password, salt) {
    if (typeof password !== 'string' || !password.length) throw new Error('비밀번호를 입력해 주세요.');
    const input = utf8.encode(password.normalize('NFC'));
    let material;
    try {
      material = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveKey']);
    } finally {
      input.fill(0);
    }
    const key = await crypto.subtle.deriveKey(
      {name: 'PBKDF2', hash: 'SHA-256', iterations: header.iterations, salt},
      material, {name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt']
    );
    return Object.freeze({key, salt: encode(salt)});
  }

  async function create(password) {
    return derive(password, random(16));
  }

  async function seal(data, {key, salt}) {
    if (!isObject(data)) invalid();
    const iv = random(12);
    const bytes = utf8.encode(JSON.stringify(data));
    try {
      if (bytes.length > limit) throw new Error('가계부 용량이 너무 큽니다.');
      const result = await crypto.subtle.encrypt(params(iv), key, bytes);
      return {...header, salt, iv: encode(iv), ciphertext: encode(new Uint8Array(result))};
    } finally {
      bytes.fill(0);
    }
  }

  async function open(envelope, password) {
    if (!isObject(envelope) ||
        Object.entries(header).some(([name, value]) => envelope[name] !== value)) invalid();
    const salt = decode(envelope.salt, 16);
    const iv = decode(envelope.iv, 12);
    const ciphertext = decode(envelope.ciphertext, 18, limit + 16);
    const keyBundle = await derive(password, salt);
    const bytes = new Uint8Array(await crypto.subtle.decrypt(params(iv), keyBundle.key, ciphertext));
    try {
      const data = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
      if (!isObject(data)) invalid();
      return {data, keyBundle};
    } finally {
      bytes.fill(0);
    }
  }

  return Object.freeze({create, seal, open});
})();
