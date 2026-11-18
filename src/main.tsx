import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '@fontsource/carlito/400.css';
import '@fontsource/carlito/400-italic.css';
import '@fontsource/carlito/700.css';
import '@fontsource/carlito/700-italic.css';
import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource/lexend/400.css';
import '@fontsource/lexend/700.css';
import '@fontsource/opendyslexic/400.css';
import '@fontsource/opendyslexic/700.css';
import '@fontsource/sniglet/400.css';
import '@fontsource/sniglet/800.css';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './astryx-themes';
import './styles.css';
import { applyTheme, initialTheme, ThemeProvider } from './lib/theme';
import { applyFontFamily, initialFontFamily } from './lib/fontFamily';
import { applyFontScale, initialFontScale } from './lib/fontSize';

applyTheme(initialTheme());
applyFontScale(initialFontScale());
applyFontFamily(initialFontFamily());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <App />
    </ThemeProvider>
  </StrictMode>,
);
