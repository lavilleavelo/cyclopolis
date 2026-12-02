import { useChartCredits } from '~/composables/useChartCredits';
import { provideChartLegend } from '~/composables/useChartLegend';
import { chartImageFilename, downloadBlob, renderChartImage, type ExportableChart } from '~/helpers/chartImage';

const FEEDBACK_MS = 2500;

type Status = 'idle' | 'working' | 'copied' | 'copyFailed' | 'downloadFailed';

const FEEDBACK: Partial<Record<Status, string>> = {
  copied: 'Image copiée',
  copyFailed: "Copie impossible, téléchargez l'image",
  downloadFailed: "Création de l'image impossible",
};

export function useChartImage() {
  const credits = useChartCredits();
  const legend = provideChartLegend();
  const status = ref<Status>('idle');
  const canCopy = typeof ClipboardItem !== 'undefined' && typeof navigator.clipboard?.write === 'function';
  let resetTimer: ReturnType<typeof setTimeout> | undefined;

  function setStatus(next: Status) {
    clearTimeout(resetTimer);
    status.value = next;
    if (next !== 'idle' && next !== 'working') {
      resetTimer = setTimeout(() => (status.value = 'idle'), FEEDBACK_MS);
    }
  }

  async function run(action: () => Promise<void>, success: Status, failure: Status) {
    setStatus('working');
    try {
      await action();
      setStatus(success);
    } catch (error) {
      console.error(error);
      setStatus(failure);
    }
  }

  function copy(chart: ExportableChart | undefined) {
    if (!chart) {
      return;
    }

    run(
      () =>
        navigator.clipboard.write([
          new ClipboardItem({ 'image/png': renderChartImage(chart, credits.value, legend()) }),
        ]),
      'copied',
      'copyFailed',
    );
  }

  function download(chart: ExportableChart | undefined) {
    if (!chart) {
      return;
    }

    run(
      async () => downloadBlob(await renderChartImage(chart, credits.value, legend()), chartImageFilename(chart)),
      'idle',
      'downloadFailed',
    );
  }

  onBeforeUnmount(() => clearTimeout(resetTimer));

  return {
    canCopy,
    working: computed(() => status.value === 'working'),
    feedback: computed(() => FEEDBACK[status.value] ?? ''),
    copy,
    download,
  };
}
