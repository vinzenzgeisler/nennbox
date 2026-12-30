import { createContext } from 'react';
/** Prevents side-effect controls in the real form from reaching public APIs. */
export const RegistrationPreviewContext = createContext(false);
