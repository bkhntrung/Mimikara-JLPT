// Sinh thang màu từ một sắc độ; mức 600 trở lên đủ đậm để đọc được chữ trên nền sáng.
// Mức 500 hay dùng cho icon mà không có biến thể dark: nên độ sáng của nó đổi theo giao diện (src/index.css)
const LIGHTNESS = { 50: 95, 100: 90, 200: 82, 300: 75, 400: 67, 600: 38, 700: 32, 800: 26, 900: 21, 950: 15 };
const tone = (hue, saturation, shift = 0) => ({
  500: `hsl(${hue} ${saturation}% var(--tone-500) / <alpha-value>)`,
  ...Object.fromEntries(Object.entries(LIGHTNESS).map(([step, l]) => [
    step,
    // Các mức rất đậm (nền ở giao diện tối) giảm bão hòa để không bị gắt
    `hsl(${hue} ${l < 28 ? Math.round(saturation * 0.6) : saturation}% ${l < 50 ? Math.max(12, l + shift) : l}% / <alpha-value>)`
  ]))
});

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Bảng màu tươi sáng: ghi đè các màu mặc định nên component vẫn dùng tên class quen thuộc.
        // slate = trung tính xanh mát, indigo = màu nhấn chính (xanh biển tươi).
        white: '#fdfefe',
        slate: {
          50: '#eef6f8',
          100: '#e4eff3',
          200: '#d0e1e8',
          300: '#b3cbd6',
          // 400 và 500 là màu chữ phụ: đổi theo giao diện sáng / tối (xem src/index.css)
          400: 'rgb(var(--slate-400) / <alpha-value>)',
          500: 'rgb(var(--slate-500) / <alpha-value>)',
          600: '#3f5664',
          700: '#324753',
          800: '#20333e',
          900: '#192a35',
          950: '#122029',
        },
        indigo: tone(204, 82),
        blue: tone(216, 72, 2),
        sky: tone(188, 78, -10),
        emerald: tone(158, 68, -9),
        amber: tone(35, 88, -6),
        orange: tone(20, 82, -1),
        rose: tone(346, 68, 4),
        purple: tone(285, 48, 4),
        violet: tone(258, 52, 6),
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', '"Inter"', '"Noto Sans JP"', 'system-ui', 'sans-serif'],
        japanese: ['"Noto Sans JP"', '"Hiragino Kaku Gothic ProN"', '"Yu Gothic UI"', '"Meiryo"', '"Be Vietnam Pro"', 'sans-serif'],
      }
    },
  },
  plugins: [],
}
