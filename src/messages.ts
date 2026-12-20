export type Language = 'en' | 'es'

export const messages = {
  en: {
    tagline: 'Your trend radar', language: 'Language', theme: 'Theme', light: 'Light', dark: 'Dark', userMenu: 'User menu',
    search: 'Search instruments', searchPlaceholder: 'Search by ticker or name', noResults: 'No instruments found',
    myInstruments: 'My instruments', instrument: 'Instrument', difference: 'vs SMA 50', trend: 'Trend', signal: 'Signal',
    portfolio: 'Portfolio', watchlist: 'Watchlist', filters: 'Filters and sorting', collections: 'Collections',
    sort: 'Sort by', default: 'Default order', ticker: 'Ticker (A–Z)', reset: 'Reset filters', close: 'Close',
    expand: 'Expand', reduce: 'Reduce', back: 'Back to My instruments', stock: 'Stock', etf: 'ETF',
    strongBullish: 'Strongly bullish', bullish: 'Bullish', neutral: 'Neutral', bearish: 'Bearish', strongBearish: 'Strongly bearish',
    buy: 'Buy', hold: 'Hold', sell: 'Sell', price: 'Price', chart: 'Price and moving averages',
    demo: 'Illustrative data', rules: 'Signal rules will be available when the strategy is defined.',
    chartRange: 'Time range', range10: '10d', range50: '50d', range200: '200d', rangeYear: '1Y', rangeMax: 'Max',
    empty: 'No saved instruments', emptyHint: 'Search for an instrument to add it to your portfolio or watchlist.',
    filteredEmpty: 'No instruments match your filters.', add: 'Add to', remove: 'Remove from',
  },
  es: {
    tagline: 'Tu radar de tendencias', language: 'Idioma', theme: 'Tema', light: 'Claro', dark: 'Oscuro', userMenu: 'Menú de usuario',
    search: 'Buscar instrumentos', searchPlaceholder: 'Buscar por ticker o nombre', noResults: 'No se encontraron instrumentos',
    myInstruments: 'Mis instrumentos', instrument: 'Instrumento', difference: 'vs SMA 50', trend: 'Tendencia', signal: 'Señal',
    portfolio: 'Cartera', watchlist: 'Seguimiento', filters: 'Filtros y orden', collections: 'Colecciones',
    sort: 'Ordenar por', default: 'Orden inicial', ticker: 'Ticker (A–Z)', reset: 'Restablecer filtros', close: 'Cerrar',
    expand: 'Ampliar', reduce: 'Reducir', back: 'Volver a Mis instrumentos', stock: 'Acción', etf: 'ETF',
    strongBullish: 'Muy alcista', bullish: 'Alcista', neutral: 'Neutral', bearish: 'Bajista', strongBearish: 'Muy bajista',
    buy: 'Comprar', hold: 'Mantener', sell: 'Vender', price: 'Precio', chart: 'Precio y medias móviles',
    demo: 'Datos ilustrativos', rules: 'Las reglas de señal estarán disponibles cuando se defina la estrategia.',
    chartRange: 'Rango temporal', range10: '10d', range50: '50d', range200: '200d', rangeYear: '1 año', rangeMax: 'Máx',
    empty: 'No hay instrumentos guardados', emptyHint: 'Busca un instrumento para añadirlo a tu cartera o seguimiento.',
    filteredEmpty: 'Ningún instrumento coincide con los filtros.', add: 'Añadir a', remove: 'Quitar de',
  },
}

export type Messages = typeof messages.en
