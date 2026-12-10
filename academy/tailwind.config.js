// Build: npx tailwindcss@3 -c academy/tailwind.config.js -i academy/assets/css/tailwind.src.css -o academy/assets/css/tailwind.css --minify
module.exports = {
  content: [__dirname + '/*.html', __dirname + '/assets/js/*.js'],
  theme: { extend: { fontFamily: { sans: ['Montserrat', 'system-ui', 'sans-serif'] } } },
};
