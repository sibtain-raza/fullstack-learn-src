import { useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { Stack } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { FONT_OPTIONS, useFontFamily } from '../lib/fontFamily';
import { DEFAULT_FONT_SCALE, useFontScale } from '../lib/fontSize';
import { AccountCard } from '../components/AccountCard';
import { useProgress } from '../lib/progress';

export function SettingsPage() {
  const { scale, smaller, larger, reset, atMin, atMax } = useFontScale();
  const [family, chooseFamily] = useFontFamily();
  const { exportJson, importJson, reset: resetProgress, completedCount } = useProgress();
  const [message, setMessage] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  function download() {
    const url = URL.createObjectURL(new Blob([exportJson()], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `jvm-path-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage('Backup downloaded.');
  }

  async function restore(file: File | undefined) {
    if (!file) return;
    if (!window.confirm('Replace the progress on this device with the backup?')) return;
    const error = importJson(await file.text());
    setMessage(error ?? 'Backup restored.');
    if (fileInput.current) fileInput.current.value = '';
  }

  function clearAll() {
    if (!window.confirm('Reset all saved progress in this browser? This cannot be undone.')) return;
    resetProgress();
    setMessage('Progress reset.');
  }

  return (
    <div className="settings-page">
      <header className="lesson-header">
        <p className="eyebrow">Preferences</p>
        <Heading level={1}>Settings</Heading>
        <Text type="supporting">Saved in this browser only.</Text>
      </header>

      <div className="settings-stack">
        <Card>
          <Stack gap={3}>
            <Heading level={2}>Text size</Heading>
            <Text type="supporting">
              Make everything on the site larger or smaller. Your browser's zoom (Ctrl/Cmd + and −)
              works as well.
            </Text>
            <Stack direction="horizontal" gap={2} align="center" wrap="wrap">
              <Button label="A−" aria-label="Decrease text size" onClick={smaller} isDisabled={atMin} />
              <Button
                label="A"
                aria-label="Reset text size to default"
                onClick={reset}
                isDisabled={scale === DEFAULT_FONT_SCALE}
              />
              <Button label="A+" aria-label="Increase text size" onClick={larger} isDisabled={atMax} />
              <span role="status" aria-live="polite">
                <Text type="supporting">Text size: {scale}%</Text>
              </span>
            </Stack>
            <p className="settings-preview">
              The quick brown fox jumps over the lazy dog. <code>System.out.println("Hello");</code>
            </p>
          </Stack>
        </Card>

        <Card>
          <Stack gap={3}>
            <Heading level={2}>Font</Heading>
            <RadioList label="Typeface" isLabelHidden value={family} onChange={chooseFamily}>
              {FONT_OPTIONS.map((option) => (
                <RadioListItem
                  key={option.id}
                  value={option.id}
                  label={<span style={{ fontFamily: option.stack, fontWeight: 700 }}>{option.label}</span>}
                  description={option.description}
                />
              ))}
            </RadioList>
          </Stack>
        </Card>

        <AccountCard />

        <Card>
          <Stack gap={3}>
            <Heading level={2}>Your data</Heading>
            <Text type="supporting">
              Progress, notes and attempts live in this browser ({completedCount} lessons completed), and
              sync between devices when you are signed in. Download a backup to keep a copy of your own.
            </Text>
            <Stack direction="horizontal" gap={2} wrap="wrap">
              <Button label="Download backup" onClick={download} />
              <Button label="Restore from file" onClick={() => fileInput.current?.click()} />
              <Button label="Reset progress" variant="destructive" onClick={clearAll} />
            </Stack>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(event) => void restore(event.target.files?.[0])}
            />
            {message ? (
              <span role="status">
                <Text type="supporting">{message}</Text>
              </span>
            ) : null}
          </Stack>
        </Card>
      </div>
    </div>
  );
}
