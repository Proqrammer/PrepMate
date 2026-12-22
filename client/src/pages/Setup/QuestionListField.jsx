import { ClipboardPaste, FolderOpen } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Input } from '@/components/Input/Input';
import { ACCEPT_ATTRIBUTE } from '@/utils/files';
import { useT } from '@/i18n';
import { FileField } from './FileField';
import styles from './Setup.module.scss';

const MAX_PASTE = 100_000;

/** The lecturer's question list: a file, or pasted text on request. */
export function QuestionListField({ value, onChange, hint }) {
  const t = useT();
  const switchTo = (mode) => (
    <Button variant="ghost" icon={mode === 'paste' ? ClipboardPaste : FolderOpen} onClick={() => onChange({ ...value, mode })}>
      {mode === 'paste' ? t('setup.list.paste') : t('setup.list.useFile')}
    </Button>
  );

  if (value.mode === 'paste') {
    return (
      <div className={styles.field}>
        <Input
          label={t('setup.list.label')}
          hint={t('setup.list.pasteHint')}
          multiline
          rows={9}
          maxLength={MAX_PASTE}
          value={value.text}
          onChange={(event) => onChange({ ...value, text: event.target.value })}
        />
        <div>{switchTo('file')}</div>
      </div>
    );
  }
  return (
    <FileField
      label={t('setup.list.label')}
      buttonLabel={value.files.length ? t('setup.chooseOther') : t('setup.chooseFile')}
      hint={hint}
      accept={ACCEPT_ATTRIBUTE}
      files={value.files}
      onChange={(files) => onChange({ ...value, files })}
    >
      {switchTo('paste')}
    </FileField>
  );
}
