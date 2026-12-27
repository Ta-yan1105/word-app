// 記録：続いているか、身についたか、自分の「わかったつもり」がどれだけ当たっているか
import { FORMATS, formatsOf, dayOf, dayParts, isFresh, sumLog } from './engine';
import { mins } from './ui';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);
const Bar = ({ label, value, note }) => (
  <li><span>{label}</span><i><b style={{ width: `${value || 0}%` }} /></i><em>{value == null ? '―' : `${value}%`}</em><small>{note}</small></li>
);

export default function Records({ items, state }) {
  const day = dayOf(), { log, prog, pace } = state;
  const days = Array.from({ length: 14 }, (_, i) => day - 13 + i).map((d) => ({ d, ...dayParts(d), s: sumLog(log, d, d).s }));
  const max = Math.max(600, ...days.map((x) => x.s)), week = sumLog(log, day - 6), month = sumLog(log, day - 29);
  const sure = pct(month.sk, month.sn), maybe = pct(month.mk, month.mn);
  const known = items.filter((it) => !isFresh(prog[it.k]) && !(prog[it.k] && prog[it.k].x)), solid = known.filter((it) => (prog[it.k].i || 0) >= 21);
  const own = items.filter((it) => prog[it.k] && prog[it.k].o).sort((a, b) => prog[b.k].t - prog[a.k].t);
  const usable = items.filter((it) => formatsOf(it).length), cards = items.filter((it) => [':e', ':j'].some((x) => prog[it.k + x] && prog[it.k + x].n)).length;
  const pagesRead = Object.entries(prog).filter(([k, r]) => /^r.+:[cbi]$/.test(k) && r.t), speed = pagesRead.filter(([, r]) => r.v).sort((a, b) => b[1].t - a[1].t).slice(0, 10).map(([, r]) => r.v);
  const p = Math.round((1 - pace) * 100);

  const read = month.sn < 10 ? '「自信あり」と10回以上答えると、見立ての確かさがここに出ます。'
    : sure < 85 ? '自信があるのに外すことが多めです。わかったつもりの語句が残っています。'
      : maybe != null && maybe >= 75 ? '「たぶん」と答えたものもよく当たっています。もっと自信を持って構いません。'
        : '自信の見立ては、おおむね合っています。';
  return (
    <main className="page">
      <h1>記録</h1>
      <section>
        <h2>この14日</h2>
        <p className="lead">この7日は{mins(week.s)}、{week.c}問に答えました。</p>
        <div className="days">{days.map((x) => <div key={x.d} title={`${x.m}/${x.d} ${mins(x.s)}`}><span>{x.s ? Math.max(1, Math.round(x.s / 60)) : ''}</span><i style={{ height: `${(x.s / max) * 100}%` }} /><small className={x.d === days[13].d ? 'now' : ''}>{x.w}</small></div>)}</div>
        <p className="small">数字は分</p>
      </section>
      <section>
        <h2>自信と結果（30日）</h2>
        <ul className="bars"><Bar label="自信あり" value={sure} note={`${month.sn}問`} /><Bar label="たぶん" value={maybe} note={`${month.mn}問`} /></ul>
        <p>{read}</p>
      </section>
      <section>
        <h2>形ごとの正答率（30日）</h2>
        <ul className="bars">{Object.entries(FORMATS).filter(([f]) => month.f[f]).map(([f, l]) => <Bar key={f} label={l} value={pct(...month.f[f])} note={`${month.f[f][1]}問`} />)}</ul>
        {!month.c && <p className="small">訓練を始めると出ます。</p>}
      </section>
      <section>
        <h2>身につき具合</h2>
        <dl className="facts"><div><dt>一問一答で「できた」になったもの</dt><dd>{cards}</dd></div>{pagesRead.length > 0 && <div><dt>読解で解いたページ</dt><dd>{new Set(pagesRead.map(([k]) => k.slice(0, -2))).size}</dd></div>}{speed.length > 0 && <div><dt>読む速さ（最近10ページ、1分あたり）</dt><dd>{Math.round(speed.reduce((a, b) => a + b, 0) / speed.length)}語</dd></div>}<div><dt>総合訓練で定着（3週間以上あけて出る）</dt><dd>{solid.length}</dd></div><div><dt>総合訓練で練習中</dt><dd>{known.length - solid.length}</dd></div><div><dt>総合訓練でまだ出ていない</dt><dd>{usable.filter((it) => isFresh(prog[it.k])).length}</dd></div></dl>
        <p>レッドラインは{p === 0 ? '標準の長さ' : p > 0 ? `標準より${p}%短く` : `標準より${-p}%長く`}{p === 0 ? 'です。' : 'なっています。'}正解の8割を線の内側で出せると、3%ずつ短くなります。</p>
      </section>
      {own.length > 0 && <section><h2>自分で書いた文</h2><ul className="rows">{own.slice(0, 50).map((it) => <li key={it.k} className="row"><div><p className="en" lang="en">{prog[it.k].o}</p><p className="src">{it.en}</p></div></li>)}</ul></section>}
    </main>
  );
}
