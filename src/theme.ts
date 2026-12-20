export type Theme = 'light' | 'dark'

const themeKey = 'trmonkey-theme'

export const themeColors: Record<Theme, string> = {
  light: '#f5f8f6',
  dark: '#14251e',
}

export function getInitialTheme(): Theme {
  try {
    const savedTheme = localStorage.getItem(themeKey)
    if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme
  } catch {
    // Storage may be unavailable in private browsing contexts.
  }

  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColors[theme])
}

export function saveTheme(theme: Theme) {
  try {
    localStorage.setItem(themeKey, theme)
  } catch {
    // The theme still works when storage is unavailable.
  }
}
