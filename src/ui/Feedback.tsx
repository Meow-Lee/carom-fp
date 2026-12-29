import { useEffect, useState, useSyncExternalStore } from 'react';
import { FEEDBACK } from '../../shared/feedback.ts';
import type { Net } from '../game/net.ts';

const when = new Intl.DateTimeFormat('ko', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** 메뉴 아래의 의견 보내기. 주인에게는 받은 의견도 보인다. */
export function Feedback({ net }: { net: Net }) {
  const n = useSyncExternalStore(net.subscribe, net.getView);
  const [open, setOpen] = useState(false), [text, setText] = useState('');
  const { note } = n;
  useEffect(() => { if (note === 'sent') setText(''); }, [note]);
  return (
    <section className="feedback">
      {!open ? <button type="button" className="plain" onClick={() => { net.clearNote(); setOpen(true); }}>의견 보내기</button> : note === 'sent' ? (
        <>
          <p className="plain" role="status">보냈습니다. 고맙습니다!</p>
          <button type="button" className="plain" onClick={() => setOpen(false)}>닫기</button>
        </>
      ) : (
        <form onSubmit={e => { e.preventDefault(); if (text.trim()) net.sendNote(text); }}>
          <label htmlFor="feedback">불편한 점이나 바라는 점을 적어 주세요</label>
          <textarea id="feedback" rows={4} maxLength={FEEDBACK.length} required value={text} onChange={e => setText(e.target.value)} />
          <small>만든 사람만 봅니다. 닉네임(있으면)과 PC인지 휴대폰인지가 함께 전달됩니다.</small>
          <span className="row"><button type="submit" disabled={note === 'sending'}>{note === 'sending' ? '보내는 중' : '보내기'}</button><button type="button" className="plain" onClick={() => setOpen(false)}>닫기</button></span>
          {note && note !== 'sending' && <p role="alert">{note.error}</p>}
        </form>
      )}
      {n.owner && <Inbox net={net} notes={n.inbox} />}
    </section>
  );
}

function Inbox({ net, notes }: { net: Net; notes: ReturnType<Net['getView']>['inbox'] }) {
  if (!notes) return <button type="button" className="plain" onClick={() => net.send({ type: 'inbox' })}>받은 의견 보기</button>;
  return (
    <div className="inbox">
      <h2>받은 의견 {notes.length}개</h2>
      {notes.map(m => (
        <article key={m.id}>
          <small>{when.format(m.at)} · {m.nick ?? '닉네임 없음'} · {m.touch ? '휴대폰' : 'PC'}</small>
          <p>{m.text}</p>
          <button type="button" className="plain" onClick={() => net.send({ type: 'discard', id: m.id })}>지우기</button>
        </article>
      ))}
      <button type="button" className="plain" onClick={() => net.send({ type: 'inbox' })}>새로 고침</button>
    </div>
  );
}
