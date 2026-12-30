import { useEffect, useState, useSyncExternalStore } from 'react';
import { FEEDBACK } from '../../shared/feedback.ts';
import type { Net } from '../game/net.ts';

/** 메뉴 아래의 의견 보내기 */
export function Feedback({ net }: { net: Net }) {
  const { note } = useSyncExternalStore(net.subscribe, net.getView);
  const [open, setOpen] = useState(false), [text, setText] = useState('');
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
    </section>
  );
}
