// Use in tailwind.config.js:  presets: [require('./tailwind.mjengosmart.preset.cjs')]
module.exports = {
  theme: {
    extend: {
      colors: {
        ms: {
          deep: '#0B3B2B', primary: '#087A55', bright: '#0A8F63', light: '#14AA72',
          accent: '#F5A912', mint: '#E8F5EF', bg: '#F3F5F7', text: '#1F2933', muted: '#52606D',
        },
      },
      fontFamily: {
        heading: ['Poppins', 'Segoe UI', 'system-ui', 'sans-serif'],
        body: ['"Source Sans 3"', 'Segoe UI', 'system-ui', 'sans-serif'],
      },
      borderRadius: { 'ms-sm': '6px', 'ms-md': '12px', 'ms-lg': '20px' },
    },
  },
};
