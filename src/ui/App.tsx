import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Game } from '../game/game.ts';
import { Net } from '../game/net.ts';
import { Hud } from './Hud.tsx';
import { Menu } from './Menu.tsx';

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [session, setSession] = useState<{ game: Game; net: Net } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let g: Game;
    try { g = new Game(canvas.current!); } catch (e) {
      console.error(e);
      setError('3D 화면을 만들지 못했습니다. 브라우저의 하드웨어 가속(WebGL)이 켜져 있는지 확인해 주세요.');
      return;
    }
    const net = new Net();
    g.attach(net);
    if (net.invited) g.change({ mode: 'online' });
    setSession({ game: g, net });
    return () => { net.dispose(); g.dispose(); };
  }, []);
  return (
    <>
      <canvas ref={canvas} />
      {error && <p className="fatal">{error}</p>}
      {session && <Overlay {...session} />}
    </>
  );
}

function Overlay({ game, net }: { game: Game; net: Net }) {
  const view = useSyncExternalStore(game.subscribe, game.getView);
  const online = view.settings.mode === 'online';
  useEffect(() => { if (online) net.enter(); }, [net, online]);
  return view.playing ? <Hud view={view} net={net} game={game} /> : <Menu game={game} net={net} view={view} />;
}
