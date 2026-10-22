import { useNavigate } from 'react-router-dom';
import type { GroupPageProps } from '../App';
import { api, uploadPhoto } from '../lib/api';
import { useAction } from '../lib/hooks';
import { placeholderPhoto, preparePhoto } from '../lib/photo';
import { groupTitle } from '../lib/scoring';
import { Back, ErrorLine } from '../components/ui';

export function PhotoUpload({ bundle, reload }: GroupPageProps) {
  const { group: g, players } = bundle;
  const nav = useNavigate();
  const { busy, error, run } = useAction();

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (g.photo_path && !confirm('Replace the group photo? All face markers will need placing again.')) return;
    const ok = await run(async () => {
      const { blob, aspect } = await preparePhoto(file);
      const path = await uploadPhoto(g.id, blob);
      await api.setPhoto(g.id, path, aspect);
      return true;
    });
    if (ok) {
      await reload();
      nav(`/g/${g.id}/calibrate`, { replace: true });
    }
  };

  const usePlaceholder = async () => {
    const ok = await run(async () => {
      const ph = await placeholderPhoto(players.length);
      const path = await uploadPhoto(g.id, ph.blob);
      await api.setPhoto(g.id, path, ph.aspect);
      await api.setMarkers(g.id, players.map((p, i) => ({ id: p.id, ...ph.markers[i]! })), ph.markerSize);
      return true;
    });
    if (ok) {
      await reload();
      nav(`/g/${g.id}/calibrate`, { replace: true });
    }
  };

  return (
    <>
      <Back to={`/g/${g.id}`}>{gronoupTitle(g)}</Back>
      <h1>Group photo</h1>
      <p className="muted">
        Take one photo of the whole group, faces clearly visible. This becomes the photo that gets crossed out each
        night, and every passport headshot is cropped from it.
      </p>
      <label className="btn btn-primary btn-block file-btn">
        {busy ? 'Uploading…' : g.photo_path ? 'Replace photo' : 'Take or choose photo'}
        <input type="file" accept="image/*" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} />
      </label>
      <ErrorLine error={error} />
      <section>
        <p className="hint">Testing without a real group?</p>
        <button className="btn btn-ghost btn-block" onClick={usePlaceholder} disabled={busy}>
          Use a placeholder photo
        </button>
      </section>
    </>
  );
}
