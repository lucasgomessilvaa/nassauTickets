import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

if (!window.speechSynthesis) {
  Object.defineProperty(window, 'speechSynthesis', {
    writable: true,
    value: {
      cancel: vi.fn(),
      speak: vi.fn(),
    },
  });
}

if (!globalThis.SpeechSynthesisUtterance) {
  globalThis.SpeechSynthesisUtterance = class SpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
      this.lang = 'pt-BR';
      this.rate = 1;
      this.pitch = 1;
    }
  };
}
