import { useEffect, useRef, useState } from 'react';
import { CHAT } from '../../shared/chat.ts';
import type { Net, NetView, Said } from '../game/net.ts';
import { TOUCH } from '../game/touch.ts';

const Line = ({ line, mine }: { line: Said; mine: boolean }) => {
  // 메뉴에 다녀와도 처음부터 다시 보이지 않게, 받은 뒤 지난 만큼 앞당겨 사라지게 한다
  const [delay] = useState(() => line.at === null ? 0 : line.at - performance.now() + 8000);
  return <p className={`line ${mine ? 'mine' : ''} fading`} style={{ animationDelay: `${delay}ms` }}><b>{line.nick}</b>{line.text}</p>;
};

/** 경기 화면 왼쪽 아래의 채팅. 쓰지 않을 때는 방금 온 말만 잠시 보인다. */
export function Feed({ net, n, typing, done }: { net: Net; n: NetView; typing: boolean; done: () => void }) {
  return (
    <div className={`feed ${typing ? 'typing' : ''}`}>
      <div role="log" style={{ display: 'contents' }}>
        {typing
          ? n.chat.slice(-8).map(l => <p key={l.id} className={`line ${l.nick === n.nick ? 'mine' : ''}`}><b>{l.nick}</b>{l.text}</p>)
          : n.chat.slice(-5).filter(l => l.at !== null).map(l => <Line key={l.id} line={l} mine={l.nick === n.nick} />)}
      </div>
      {typing ? <Entry net={net} done={done} /> : !n.closed && !TOUCH && <small>Enter 채팅</small>}
    </div>
  );
}

/** 말을 쓰는 칸. done이 있으면 보낸 뒤 닫는다. */
function Entry({ net, done }: { net: Net; done?: () => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const send = () => {
    const failed = net.say(text);
    setError(failed ?? '');
    if (failed) return;
    setText('');
    done?.();
  };
  // 한글을 조합하는 중의 Enter는 글자만 확정하고, form의 제출은 그다음 Enter에 일어난다
  const input = (
    <input type="text" aria-label="채팅" enterKeyHint="send" placeholder={done && !TOUCH ? 'Enter로 보내기, 비워 두고 누르면 닫기' : '할 말을 쓰세요'} maxLength={CHAT.length} autoComplete="off" autoFocus={!!done} value={text}
      onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && e.repeat) e.preventDefault(); }} onBlur={done} />
  );
  return (
    <form onSubmit={e => { e.preventDefault(); send(); }}>
      {done ? input : <span className="row">{input}<button type="submit" className="plain">보내기</button></span>}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

/** 메뉴에서 쓰는 채팅 */
export function Talk({ net, n }: { net: Net; n: NetView }) {
  const lines = useRef<HTMLDivElement>(null);
  useEffect(() => { lines.current?.scrollTo(0, lines.current.scrollHeight); }, [n.chat]);
  return (
    <section className="talk" aria-label="채팅">
      {n.chat.length > 0 && <div className="lines" role="log" ref={lines}>{n.chat.map(l => <p key={l.id} className={l.nick === n.nick ? 'mine' : ''}><b>{l.nick}</b>{l.text}</p>)}</div>}
      <Entry net={net} />
    </section>
  );
}
