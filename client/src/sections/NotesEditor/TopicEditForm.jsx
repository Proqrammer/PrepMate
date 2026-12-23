import { useMemo, useState } from 'react';
import { Eye, EyeOff, Plus, RotateCcw, Save, Trash2, X } from 'lucide-react';
import { Button } from '@/components/Button/Button';
import { Badge } from '@/components/Badge/Badge';
import { Callout } from '@/components/Callout/Callout';
import { Input } from '@/components/Input/Input';
import { useToast } from '@/hooks/useToast';
import { updateTopic } from '@/services/notes.service';
import { getErrorMessage, getErrorStatus } from '@/utils/errors';
import { MarkdownEditor } from './MarkdownEditor';
import { useT } from '@/i18n';
import styles from './TopicEditForm.module.scss';

const LIMITS = { title: 300, summary: 2000, explanation: 60000, point: 1000, term: 200, definition: 2000, points: 60, terms: 80 };

const key = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
const termKey = (t) => key(t.term);
const sameList = (a, b, keyOf = (x) => x) => a.length === b.length && a.every((item, i) => keyOf(item) === keyOf(b[i]));
const termString = (t) => `${t.term}\u0000${t.definition}`;

/** Visible list + restorable hidden items of one kind; own items are editable, generated ones hideable. */
function ListEditor({ title, items, hidden, ownKeys, keyOf, renderText, onChange, onRestore, addForm, kind }) {
  const t = useT();
  // While an own item is being typed it stays an input, also when its text happens to equal a generated item.
  const [editing, setEditing] = useState(null);
  return (
    <fieldset className={styles.list}>
      <legend className={styles.listTitle}>{title}</legend>
      {items.length === 0 && <p className={styles.muted}>{t(`notesEditor.list.${kind}.none`)}</p>}
      <ul className={styles.items} role="list">
        {items.map((item, index) => {
          const own = index === editing || ownKeys.has(keyOf(item));
          return (
            // Index keys: editing an own item changes its text, and the input must keep focus.
            <li
              key={index}
              className={styles.item}
              onFocus={(event) => own && event.target.matches('input, textarea') && setEditing(index)}
              onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setEditing(null)}
            >
              <div className={styles.itemText}>
                {renderText(item, own, (next) => onChange(items.map((x, i) => (i === index ? next : x))))}
              </div>
              {own && (
                <Badge tone="teal" size="sm">
                  {t('notesEditor.list.yours')}
                </Badge>
              )}
              <Button
                variant="ghost"
                size="sm"
                iconOnly
                icon={own ? Trash2 : EyeOff}
                onClick={() => {
                  setEditing(null);
                  onChange(items.filter((_, i) => i !== index));
                }}
              >
                {own ? t(`notesEditor.list.${kind}.remove`) : t(`notesEditor.list.${kind}.hide`)}
              </Button>
            </li>
          );
        })}
      </ul>
      {hidden.length > 0 && (
        <details className={styles.hidden}>
          <summary>
            {t(`notesEditor.list.${kind}.hidden`, { count: hidden.length })}
          </summary>
          <ul className={styles.items} role="list">
            {hidden.map((item, index) => (
              <li key={`${keyOf(item)}-${index}`} className={styles.item}>
                <div className={styles.hiddenText}>{renderText(item, false)}</div>
                <Button variant="ghost" size="sm" icon={Eye} onClick={() => onRestore(item)}>
                  {t('notesEditor.list.restore')}
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {addForm}
    </fieldset>
  );
}

/**
 * Edit form of one topic: title, summary, Markdown explanation, and the lists (hide / restore
 * generated items, add own key points and key terms). Saves only what changed.
 */
export function TopicEditForm({ topic, onSaved, onCancel }) {
  const t = useT();
  const toast = useToast();
  const [title, setTitle] = useState(topic.title);
  const [summary, setSummary] = useState(topic.summary ?? '');
  const [explanation, setExplanation] = useState(topic.explanation ?? '');
  const [keyPoints, setKeyPoints] = useState(topic.keyPoints ?? []);
  const [keyTerms, setKeyTerms] = useState(topic.keyTerms ?? []);
  const [examples, setExamples] = useState(topic.examples ?? []);
  const [newPoint, setNewPoint] = useState('');
  const [newTerm, setNewTerm] = useState({ term: '', definition: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);

  const original = topic.original ?? {};
  // Generated items = shown minus own + hidden (same rule as the server).
  const generated = useMemo(() => {
    const ownPoints = new Set((topic.own?.keyPoints ?? []).map(key));
    const ownTerms = new Set((topic.own?.keyTerms ?? []).map(key));
    const ownExamples = new Set((topic.own?.examples ?? []).map(key));
    return {
      keyPoints: [...(topic.keyPoints ?? []).filter((p) => !ownPoints.has(key(p))), ...(topic.hidden?.keyPoints ?? [])],
      keyTerms: [...(topic.keyTerms ?? []).filter((t) => !ownTerms.has(termKey(t))), ...(topic.hidden?.keyTerms ?? [])],
      examples: [...(topic.examples ?? []).filter((e) => !ownExamples.has(key(e))), ...(topic.hidden?.examples ?? [])],
    };
  }, [topic]);
  const genPointKeys = new Set(generated.keyPoints.map(key));
  const genTerms = new Map(generated.keyTerms.map((t) => [termKey(t), t]));
  const genExampleKeys = new Set(generated.examples.map(key));
  const ownPointKeys = new Set(keyPoints.map(key).filter((k) => !genPointKeys.has(k)));
  const ownTermKeys = new Set(
    keyTerms.filter((t) => !genTerms.has(termKey(t)) || key(genTerms.get(termKey(t)).definition) !== key(t.definition)).map(termKey),
  );
  const ownExampleKeys = new Set(examples.map(key).filter((k) => !genExampleKeys.has(k)));
  const hiddenPoints = generated.keyPoints.filter((p) => !keyPoints.some((x) => key(x) === key(p)));
  const hiddenTerms = generated.keyTerms.filter((t) => !keyTerms.some((x) => termKey(x) === termKey(t)));
  const hiddenExamples = generated.examples.filter((e) => !examples.some((x) => key(x) === key(e)));

  const changes = {};
  if (title.trim() !== topic.title) changes.title = title.trim();
  if (summary.trim() !== (topic.summary ?? '')) changes.summary = summary.trim();
  if (explanation !== (topic.explanation ?? '')) changes.explanation = explanation;
  if (!sameList(keyPoints, topic.keyPoints ?? [])) changes.keyPoints = keyPoints.map((p) => p.trim()).filter(Boolean);
  if (!sameList(keyTerms, topic.keyTerms ?? [], termString)) {
    changes.keyTerms = keyTerms.map((t) => ({ term: t.term.trim(), definition: t.definition.trim() })).filter((t) => t.term && t.definition);
  }
  if (!sameList(examples, topic.examples ?? [])) changes.examples = examples;
  const dirty = Object.keys(changes).length > 0;
  const titleError = title.trim() ? '' : t('notesEditor.titleRequired');

  const save = async (event) => {
    event.preventDefault();
    if (!dirty || titleError) return;
    setSaving(true);
    setError('');
    setConflict(false);
    try {
      const saved = await updateTopic(topic.id, { ...changes, baseUpdatedAt: topic.updatedAt });
      toast.success(t('notesEditor.topicSaved'));
      onSaved(saved);
    } catch (err) {
      if (getErrorStatus(err) === 409) setConflict(true);
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const addPoint = () => {
    const text = newPoint.trim();
    if (!text || keyPoints.some((p) => key(p) === key(text))) return;
    setKeyPoints((list) => [...list, text]);
    setNewPoint('');
  };
  const addTerm = () => {
    const term = { term: newTerm.term.trim(), definition: newTerm.definition.trim() };
    if (!term.term || !term.definition) return;
    setKeyTerms((list) => [...list.filter((t) => termKey(t) !== termKey(term)), term]);
    setNewTerm({ term: '', definition: '' });
  };

  const restoreLink = (field, setter) =>
    typeof original[field] === 'string' && (
      <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => setter(original[field])} className={styles.restore}>
        {t(`notesEditor.restoreGenerated.${field}`)}
      </Button>
    );

  return (
    <form className={styles.form} onSubmit={save} aria-labelledby={`edit-title-${topic.id}`} noValidate>
      <div className={styles.formHead}>
        <h2 id={`edit-title-${topic.id}`} className={styles.formTitle}>
          {t('notesEditor.editTopic')}
        </h2>
        <p className={styles.muted}>{t('notesEditor.editHint')}</p>
      </div>

      <div className={styles.field}>
        <Input label={t('notesEditor.fields.title')} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.title} error={titleError} required />
        {restoreLink('title', setTitle)}
      </div>
      <div className={styles.field}>
        <Input
          label={t('readAloud.sections.summary')}
          multiline
          rows={3}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          maxLength={LIMITS.summary}
          showCount
        />
        {restoreLink('summary', setSummary)}
      </div>
      <div className={styles.field}>
        <MarkdownEditor label={t('common.explanation')} value={explanation} onChange={setExplanation} maxLength={LIMITS.explanation} rows={14} />
        {restoreLink('explanation', setExplanation)}
      </div>

      <ListEditor
        title={t('common.keyPoints')}
        kind="keyPoints"
        items={keyPoints}
        hidden={hiddenPoints}
        ownKeys={ownPointKeys}
        keyOf={key}
        onChange={setKeyPoints}
        onRestore={(item) => setKeyPoints((list) => [...list, item])}
        renderText={(item, own, update) =>
          own && update ? (
            <Input label={t('notesEditor.fields.yourPoint')} hideLabel value={item} maxLength={LIMITS.point} onChange={(e) => update(e.target.value)} />
          ) : (
            <span>{item}</span>
          )
        }
        addForm={
          <div className={styles.addRow}>
            <Input
              label={t('notesEditor.fields.addPoint')}
              value={newPoint}
              maxLength={LIMITS.point}
              onChange={(e) => setNewPoint(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addPoint();
                }
              }}
              className={styles.grow}
            />
            <Button variant="secondary" icon={Plus} onClick={addPoint} disabled={!newPoint.trim() || keyPoints.length >= LIMITS.points}>
              {t('common.add')}
            </Button>
          </div>
        }
      />

      <ListEditor
        title={t('common.keyTerms')}
        kind="keyTerms"
        items={keyTerms}
        hidden={hiddenTerms}
        ownKeys={ownTermKeys}
        keyOf={termKey}
        onChange={setKeyTerms}
        onRestore={(item) => setKeyTerms((list) => [...list, item])}
        renderText={(item, own, update) =>
          own && update ? (
            <div className={styles.termEdit}>
              <Input label={t('cheatSheet.kinds.term')} hideLabel value={item.term} maxLength={LIMITS.term} onChange={(e) => update({ ...item, term: e.target.value })} />
              <Input
                label={t('examQuestions.kinds.definition')}
                hideLabel
                multiline
                rows={2}
                value={item.definition}
                maxLength={LIMITS.definition}
                onChange={(e) => update({ ...item, definition: e.target.value })}
              />
            </div>
          ) : (
            <span>
              <strong>{item.term}</strong> — {item.definition}
            </span>
          )
        }
        addForm={
          <div className={styles.addTerm}>
            <Input
              label={t('notesEditor.fields.newTerm')}
              value={newTerm.term}
              maxLength={LIMITS.term}
              onChange={(e) => setNewTerm((t) => ({ ...t, term: e.target.value }))}
            />
            <Input
              label={t('examQuestions.kinds.definition')}
              multiline
              rows={2}
              value={newTerm.definition}
              maxLength={LIMITS.definition}
              onChange={(e) => setNewTerm((t) => ({ ...t, definition: e.target.value }))}
            />
            <Button
              variant="secondary"
              icon={Plus}
              onClick={addTerm}
              disabled={!newTerm.term.trim() || !newTerm.definition.trim() || keyTerms.length >= LIMITS.terms}
            >
              {t('notesEditor.fields.addTerm')}
            </Button>
          </div>
        }
      />

      {(examples.length > 0 || hiddenExamples.length > 0) && (
        <ListEditor
          title={t('common.examples')}
          kind="examples"
          items={examples}
          hidden={hiddenExamples}
          ownKeys={ownExampleKeys}
          keyOf={key}
          onChange={setExamples}
          onRestore={(item) => setExamples((list) => [...list, item])}
          renderText={(item) => <span className={styles.example}>{item}</span>}
        />
      )}

      {error && (
        <Callout tone="danger" role="alert" title={conflict ? t('notesEditor.changedMeanwhile') : t('notesEditor.saveFailed')}>
          <p>{error}</p>
        </Callout>
      )}

      <div className={styles.actions}>
        <Button variant="ghost" icon={X} onClick={onCancel} disabled={saving}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" icon={Save} loading={saving} disabled={!dirty || Boolean(titleError)}>
          {t('common.saveChanges')}
        </Button>
      </div>
    </form>
  );
}
