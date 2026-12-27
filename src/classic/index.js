// 生徒向けに作った旧 REDLINE VOCABULARY。設定の「旧版を開く」から開く
import '../index.css';

// 書体は別に読む（電波がなくて書体を取れないときも、画面は開くように）
const fonts = document.createElement('link');
fonts.rel = 'stylesheet';
fonts.href = 'https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;600;700;900&family=Inter:wght@400;500;600;700;800;900&family=Lora:ital,wght@0,400;0,600;0,700;1,400;1,600;1,700&family=Shippori+Mincho:wght@400;500;600;700;800&family=BIZ+UDPGothic:wght@400;700&family=Noto+Sans+JP:wght@300;400;700;900&family=DM+Mono:wght@400;500&display=swap';
document.head.appendChild(fonts);

export { default } from './App';
