import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { excoPin } from '../lib/device';
import { placeholderPhoto, preparePhoto } from '../lib/photo';
import type { Group, Player } from '../lib/types';
import { Face } from '../components/Face';
import { CurseStat } from '../components/CurseInfo';
import { Passport } from '../components/Passport';
import { Cross, CrossSvg, PhotoStage, type StageMarker } from '../components/PhotoStage';
import { VotePicker } from '../components/VotePicker';
import { Back, ErrorLine } from '../components/ui';

/**
 * Design gallery: every visual component rendered with mock data, so passports,
 * face crops and the death crosses can be tuned without playing a game.
 * Nothing here reads or writes the database.
 */
export function Gallery() {
  if (!excoPin()) {
    return (
      <>
        <Back to="/">Home</Back>
        <h1>Design gallery</h1>
        <p>Unlock the <Link to="/admin">admin dashboard</Link> first.</p>
      </>
    );
  }
  return <GalleryBoard />;
}

const NAMES = ['Anya Petrova', 'Ben', 'Chioma Okafor', 'Dmitri', 'Eun-ji Park', 'Farhan', 'Greta Lindqvist', 'Hugo',
  'Isla', 'Jonah Whitcombe', 'Kiri', 'Lena Marchetti', 'Mateo', 'Nadia', 'Oskar', 'Priya'];
const LONG_NAME = 'Maximiliana Wolkenstein-Oberhauser';

interface Photo {
  url: string;
  aspect: number;
  markers: { x: number; y: number }[];
  markerSize: number;
}

const SECTIONS = ['Passports', 'Faces', 'Photo stage', 'Verdict', 'Lists', 'Bits'] as const;

function GalleryBoard() {
  const [count, setCount] = useState(8);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [custom, setCustom] = useState(false);
  const [markerSize, setMarkerSize] = useState(0.08);
  const [error, setError] = useState<string | null>(null);

  // A fresh stand-in photo whenever the headcount changes (unless a real photo is loaded).
  useEffect(() => {
    if (custom) return;
    let url: string | null = null;
    let live = true;
    placeholderPhoto(count).then(({ blob, aspect, markers, markerSize }) => {
      url = URL.createObjectURL(blob);
      if (!live) return URL.revokeObjectURL(url);
      setPhoto({ url, aspect, markers, markerSize });
      setMarkerSize(markerSize);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [count, custom]);

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const { blob, aspect } = await preparePhoto(file);
      setCustom(true);
      // Keep the current markers; drag them onto real faces in the Photo stage section.
      setPhoto((p) => ({ url: URL.createObjectURL(blob), aspect, markers: p?.markers ?? [], markerSize }));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const setMarker = (i: number, x: number, y: number) =>
    setPhoto((p) => p && { ...p, markers: p.markers.map((m, j) => (j === i ? { x, y } : m)) });

  return (
    <>
      <Back to="/admin">Admin</Back>
      <h1>Design gallery</h1>
      <p className="muted">Mock data only. Edit <code>styles.css</code> or the components and the dev server reloads here.</p>

      <div className="card gal-controls">
        <label>
          Players <span className="opt">{count}</span>
          <input type="range" min={4} max={16} value={count} disabled={custom}
            onChange={(e) => setCount(Number(e.target.value))} />
        </label>
        <label>
          Marker size <span className="opt">{markerSize.toFixed(3)}</span>
          <input type="range" min={0.02} max={0.25} step={0.002} value={markerSize}
            onChange={(e) => setMarkerSize(Number(e.target.value))} />
        </label>
        <div className="btn-row">
          <label className="btn btn-sm file-btn">
            Use a real photo
            <input type="file" accept="image/*" onChange={upload} />
          </label>
          {custom && <button className="btn btn-ghost btn-sm" onClick={() => setCustom(false)}>Back to stand-in</button>}
        </div>
        <ErrorLine error={error} />
        <nav className="chips">
          {SECTIONS.map((s) => (
            <button key={s} onClick={() => document.getElementById(slug(s))?.scrollIntoView({ behavior: 'smooth' })}>{s}</button>
          ))}
        </nav>
      </div>

      {photo ? <Specimens photo={photo} count={count} markerSize={markerSize} onMove={setMarker} /> : <p className="muted">Drawing stand-in photo…</p>}
    </>
  );
}

function Specimens({ photo, count, markerSize, onMove }: {
  photo: Photo;
  count: number;
  markerSize: number;
  onMove: (i: number, x: number, y: number) => void;
}) {
  const group: Group = useMemo(() => mockGroup(photo, markerSize), [photo, markerSize]);
  const players = useMemo(
    () => Array.from({ length: Math.min(count, photo.markers.length) }, (_, i) => mockPlayer(i, photo.markers[i]!)),
    [count, photo.markers],
  );
  const [p0, p1, p2, p3] = players as [Player, Player, Player, Player];
  const noPhoto = { ...group, photo_path: null };

  return (
    <>
      <PassportSection group={group} noPhoto={noPhoto} players={players} />

      <Section title="Faces">
        <p className="hint">The same crop from the group photo, at every size the app uses.</p>
        <div className="gal-row">
          <Specimen label=".thumb (roster)"><Face group={group} player={p0} className="thumb" /></Specimen>
          <Specimen label=".ballot-face"><Face group={group} player={p0} className="ballot-face" /></Specimen>
          <Specimen label=".me-face (phone)"><Face group={group} player={p0} className="me-face" /></Specimen>
          <Specimen label=".pp-photo"><Face group={group} player={p0} className="pp-photo" /></Specimen>
          <Specimen label=".pp-photo faded"><Face group={group} player={p0} className="pp-photo face--faded" /></Specimen>
          <Specimen label=".verdict-photo"><Face group={group} player={p0} className="verdict-photo" /></Specimen>
          <Specimen label="no photo"><Face group={noPhoto} player={p0} className="me-face" /></Specimen>
        </div>
      </Section>

      <StageSection group={group} players={players} onMove={onMove} />

      <VerdictSection group={group} player={p1} />

      <Section title="Lists">
        <div className="gal-split">
          <div>
            <p className="gal-label">Roster (Group Leader dashboard)</p>
            <ul className="list roster">
              {[p0, { ...p1, alive: false, died_round: 2 }, p2].map((p) => (
                <li key={p.id} className={p.alive ? '' : 'spirit'}>
                  <Face group={group} player={p} className="thumb" />
                  <span className="who">
                    {p.name}
                    <small>{p.alive ? 'Living · on their phone' : `Spirit · since night ${p.died_round}`}</small>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <p className="gal-label">Ballot (player phone)</p>
            <div className="ballot">
              {[p0, p2, p3].map((p, i) => (
                <button key={p.id} className={i === 1 ? 'sel' : ''}>
                  <Face group={group} player={p} className="ballot-face" />
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </Section>

      <Section title="Bits">
        <div className="stats">
          <div className="stat"><b>6/8</b><span>Living</span></div>
          <CurseStat marks={3} />
          <div className="stat"><b>142</b><span>Points</span></div>
        </div>
        <div className="ic-callout">Tell the room IC: this group carries <b>3</b> curse marks.</div>
        <p className="join-code">K7QX</p>
        <p className="big-line">The lights flicker. Someone did not make it through the night…</p>
        <p className="name-lg show">{p0.name}</p>
        <div className="chips">
          <button className="done">{p0.name}</button>
          <button className="sel">{p1.name}</button>
          <button>{p2.name}</button>
        </div>
        <div className="btn-row">
          <button className="btn btn-primary">Primary</button>
          <button className="btn">Default</button>
          <button className="btn btn-ghost">Ghost</button>
          <button className="btn btn-danger">Danger</button>
        </div>
        <p className="mt"><span className="chip">Hotel Lobby</span> <span className="chip chip--red">Room 2</span></p>
        <ErrorLine error="Something went wrong (sample error)." />
      </Section>
    </>
  );
}

const HERRINGS = [
  {
    title: 'Red herring 1: birthplace',
    dead: 'Fontaine or Snezhnaya, never Monad. Golden Age immigrants who never left.',
    living: 'A mix of all three: about 30% Monad, the rest split between Fontaine and Snezhnaya.',
    reading: 'A Monad birthplace clears a player. A foreign one proves nothing, since most of the living have one too.',
  },
  {
    title: 'Red herring 2: desaturated photo (bad scan)',
    dead: 'Always slightly desaturated.',
    living: 'Crisp, except about a third who also get the faded photo as a "bad scan".',
    reading: 'A faded photo proves nothing on its own, but a crisp one still clears a player.',
  },
  {
    title: 'Red herring 3: purpose of visit',
    dead: 'Always "Returning home".',
    living: '"The Grand Finale", except about a quarter who also read "Returning home".',
    reading: '"The Grand Finale" clears a player. "Returning home" proves nothing on its own.',
  },
];

function PassportSection({ group, noPhoto, players }: { group: Group; noPhoto: Group; players: Player[] }) {
  const [large, setLarge] = useState(false);
  const [name, setName] = useState('');
  const [p0, p1] = players as [Player, Player];
  const featured = name.trim() ? { ...p0, name: name.trim() } : p0;
  const pp = (label: string, g: Group, p: Player, faded: boolean, grandFinale = false) => (
    <Specimen label={label} wide>
      <Passport group={g} player={p} faded={faded} large={large} grandFinale={grandFinale} />
    </Specimen>
  );

  return (
    <Section title="Passports">
      <div className="inline">
        <label>
          Name on the passport
          <input value={name} placeholder={p0.name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button className="btn btn-sm" onClick={() => setName(LONG_NAME)}>Long name</button>
        <button className={`btn btn-sm${large ? ' btn-primary' : ''}`} onClick={() => setLarge(!large)}>Large</button>
      </div>
      <p className="hint">Normal and faded side by side. There are no conclusive tells yet: each clue below is a red herring that clears a player one way but proves nothing the other. Every rule is fixed per player, so the same passport always reads the same.</p>
      <div className="gal-herrings">
        {HERRINGS.map((h) => (
          <div key={h.title} className="card">
            <p className="gal-label">{h.title}</p>
            <dl>
              <dt>Dead</dt><dd>{h.dead}</dd>
              <dt>Living</dt><dd>{h.living}</dd>
              <dt>Reads as</dt><dd>{h.reading}</dd>
            </dl>
          </div>
        ))}
      </div>
      <div className={large ? 'gal-pp gal-pp--lg' : 'gal-pp'}>
        {pp('Villager', group, featured, false, true)}
        {pp('One of the Dead (faded)', group, featured, true)}
        {pp('Eliminated (crossed out)', group, { ...p1, alive: false }, false)}
        {pp('Eliminated, one of the Dead', group, { ...p1, alive: false }, true)}
        {pp('No photo yet', noPhoto, featured, false)}
      </div>
    </Section>
  );
}

function StageSection({ group, players, onMove }: {
  group: Group;
  players: Player[];
  onMove: (i: number, x: number, y: number) => void;
}) {
  const [selected, setSelected] = useState(0);
  const [earlier, setEarlier] = useState(1);
  const [tonight, setTonight] = useState(2);
  const [replay, setReplay] = useState(0);
  const [suspect, setSuspect] = useState<string | null>(null);
  const markers = players.map(toMarker);
  const crossed = markers.slice(0, earlier);
  const animate = markers.slice(earlier, earlier + tonight);

  return (
    <Section title="Photo stage">
      <p className="gal-label">Calibration markers · tap the photo to move the selected one</p>
      <div className="chips">
        {players.map((p, i) => (
          <button key={p.id} className={i === selected ? 'sel' : ''} onClick={() => setSelected(i)}>{p.name}</button>
        ))}
      </div>
      <PhotoStage group={group} markers={markers} selectedId={players[selected]?.id}
        onPlace={(x, y) => onMove(selected, x, y)} />

      <p className="gal-label mt">Night reveal · earlier deaths static, tonight’s animated</p>
      <div className="inline">
        <label>
          Earlier deaths <span className="opt">{earlier}</span>
          <input type="range" min={0} max={players.length} value={earlier} onChange={(e) => setEarlier(Number(e.target.value))} />
        </label>
        <label>
          Taken tonight <span className="opt">{animate.length}</span>
          <input type="range" min={0} max={4} value={tonight} onChange={(e) => setTonight(Number(e.target.value))} />
        </label>
        <button className="btn btn-sm" onClick={() => setReplay(replay + 1)}>Replay</button>
      </div>
      <PhotoStage key={replay} group={group} crossed={crossed} animate={animate} faces={markers} />

      <p className="gal-label mt">Spotlight ballot · earlier deaths are out of the running</p>
      <VotePicker group={group} choice={suspect}
        players={players.map((p, i) => ({ ...p, alive: i >= earlier }))} onChoose={setSuspect} />

      <p className="gal-label mt">Single cross</p>
      <div className="gal-row">
        <Specimen label="static">
          <div className="gal-cross" style={{ ['--ms' as string]: 0.7 }}><Cross m={{ x: 0.5, y: 0.5 }} /></div>
        </Specimen>
        <Specimen label="animated">
          <div key={replay} className="gal-cross" style={{ ['--ms' as string]: 0.7 }}><Cross m={{ x: 0.5, y: 0.5 }} delay={0.2} /></div>
        </Specimen>
      </div>
    </Section>
  );
}

function VerdictSection({ group, player }: { group: Group; player: Player }) {
  const [replay, setReplay] = useState(0);
  return (
    <Section title="Verdict">
      <div className="btn-row">
        <button className="btn btn-sm" onClick={() => setReplay(replay + 1)}>Replay</button>
      </div>
      <div className="show" key={replay}>
        <p className="muted">The group has chosen</p>
        <div className="verdict-face">
          <Face group={group} player={player} className="verdict-photo" />
          <div className="xo xo--anim" style={{ ['--d' as string]: '0.2s' }}><CrossSvg /></div>
        </div>
        <p className="name-lg">{player.name}</p>
        <p className="big-line later" style={{ ['--d' as string]: '1.2s' }}>
          {player.name} is cast out and joins the dead.
        </p>
      </div>
    </Section>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section id={slug(title)} className="gal-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Specimen({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <figure className={`gal-spec${wide ? ' gal-spec--wide' : ''}`}>
      {children}
      <figcaption className="gal-label">{label}</figcaption>
    </figure>
  );
}

const slug = (s: string) => `gal-${s.toLowerCase().replace(/\s+/g, '-')}`;
const toMarker = (p: Player): StageMarker => ({ id: p.id, name: p.name, x: p.marker_x ?? 0, y: p.marker_y ?? 0 });

function mockGroup(photo: Photo, markerSize: number): Group {
  return {
    id: 'gallery', number: 7, name: 'Gallery', code: 'K7QX',
    photo_path: photo.url, photo_aspect: photo.aspect, marker_size: markerSize,
    round: 2, stage: 'night', curse_marks: 3, first_room: 0, chorus: false, wolf_count: null, finale_phase: 'start', finale_picks: 0,
    created_at: '', updated_at: '',
  };
}

function mockPlayer(i: number, m: { x: number; y: number }): Player {
  return {
    id: `gallery-${i}`, group_id: 'gallery', seat: i, name: NAMES[i % NAMES.length]!,
    alive: true, died_round: null, died_cause: null, marker_x: m.x, marker_y: m.y,
    linked: true, voted_round: null, finale_voted: null,
  };
}
