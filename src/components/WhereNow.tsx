import { lazy, Suspense, useEffect, useRef, useState, type RefObject } from 'react';
import { Link, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { locationName, placesForGroup, type PlaceKey } from '../lib/places';
import type { Group } from '../lib/types';

const loadMap = () => import('../pages/MapPage');
// Leaflet only loads for the map.
const CityMap = lazy(() => loadMap().then((m) => ({ default: m.CityMap })));

/**
 * The "You are at" card, and the city map it opens. The map has its own URL (`base` + "/map"),
 * so the phone's back button closes it; that route must render the same page as `base`,
 * so the screen underneath stays mounted.
 */
export function WhereNow({ group, base }: { group: Group; base: string }) {
  const mapOpen = !!useMatch(`${base}/map`);
  const card = useRef<HTMLAnchorElement>(null);
  // Fetch the map's code early, so tapping the card opens it without a wait.
  useEffect(() => {
    void loadMap();
  }, []);
  return (
    <>
      {/* The map works out where the group is from the group itself, so the link needs no state. */}
      <Link className="where-now" to={`${base}/map`} ref={card}>
        <span>
          <small>You are at</small>
          <strong>{locationName(group)}</strong>
        </span>
        <span className="where-now__map">City map ›</span>
      </Link>
      <MapOverlay open={mapOpen} here={placesForGroup(group)} origin={card} base={base} />
    </>
  );
}

/** The city map over the screen: it grows out of the "You are at" card and shrinks back into it. */
function MapOverlay({
  open,
  here,
  origin,
  base,
}: {
  open: boolean;
  here: PlaceKey[];
  origin: RefObject<HTMLAnchorElement | null>;
  base: string;
}) {
  const nav = useNavigate();
  const { key } = useLocation();
  const [shown, setShown] = useState(open);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (open) {
      setShown(true);
      setClosing(false);
    } else setClosing(true);
  }, [open]);
  if (!shown) return null;
  // Back through history when we came from the screen underneath; a fresh visit has nowhere to go back to.
  const back = () => (key !== 'default' ? nav(-1) : nav(base, { replace: true }));
  return (
    <Suspense fallback={null}>
      <CityMap
        here={here}
        onBack={back}
        origin={() => origin.current}
        closing={closing}
        onClosed={() => {
          setShown(false);
          setClosing(false);
        }}
      />
    </Suspense>
  );
}
