import { useUiStore } from '../../store/uiStore';

export function Announcer() {
  const announcement = useUiStore((state) => state.announcement);
  return (
    <p aria-live="polite" className="sr-only">
      {announcement}
    </p>
  );
}
