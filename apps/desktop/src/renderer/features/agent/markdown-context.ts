import { createContext } from 'react';

export const MarkdownContext = createContext({ text: '', streaming: false, allowCards: true });
