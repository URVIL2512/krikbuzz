import { useEffect, useState } from 'react';
import { errorMessage } from '../../services/api';
import {
  disablePush,
  enablePush,
  getPushStatus,
  isIOS,
  isStandalone,
  type PushStatus,
} from '../../services/push';
import { useUiStore } from '../../store/uiStore';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';

const MESSAGES: Record<PushStatus, string> = {
  on: 'Wicket alerts are on for this device.',
  off: 'Wicket alerts are off. Your browser will ask for permission when you turn them on.',
  blocked: 'Notifications are blocked. Allow them for this site in your browser settings.',
  unsupported:
    isIOS() && !isStandalone()
      ? 'This browser does not support notifications. On iPhone, add the app to your home screen first: tap Share, then "Add to Home Screen", then open it from there.'
      : 'This browser does not support notifications. Try opening this page in an up-to-date Chrome, Firefox, or Edge.',
  unavailable: 'Notifications are not available on this server right now.',
};

export function usePushStatus() {
  const [status, setStatus] = useState<PushStatus>('off');
  useEffect(() => {
    getPushStatus().then(setStatus, () => setStatus('unavailable'));
  }, []);
  return { status, setStatus };
}

interface NotificationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  status: PushStatus;
  onStatusChange: (status: PushStatus) => void;
}

export function NotificationDialog({
  isOpen,
  onClose,
  status,
  onStatusChange,
}: NotificationDialogProps) {
  const [isSaving, setIsSaving] = useState(false);
  const showToast = useUiStore((state) => state.showToast);
  const canChange = status === 'on' || status === 'off';

  async function handleChange() {
    setIsSaving(true);
    try {
      const nextStatus = status === 'on' ? await disablePush() : await enablePush();
      onStatusChange(nextStatus);
      if (nextStatus === 'on') showToast('Wicket alerts are on', 'success');
    } catch (error) {
      showToast(errorMessage(error), 'error');
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      title="Wicket alerts"
      description="Get a notification whenever a wicket falls, even when the app is closed."
    >
      <p className="rounded-lg bg-raised p-4 text-sm">{MESSAGES[status]}</p>
      {(status === 'off' || status === 'blocked') && (
        <p className="mt-2 text-xs text-muted">Supported on both iPhone and Android.</p>
      )}
      {canChange && (
        <Button
          className="mt-4 w-full"
          variant={status === 'on' ? 'secondary' : 'primary'}
          isLoading={isSaving}
          onClick={handleChange}
        >
          {status === 'on' ? 'Turn off wicket alerts' : 'Turn on wicket alerts'}
        </Button>
      )}
    </Dialog>
  );
}
