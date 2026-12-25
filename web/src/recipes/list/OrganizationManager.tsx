import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import {
  createFolder,
  createTag,
  deleteFolder,
  deleteTag,
  listFolders,
  listTags,
  updateFolder,
  updateTag,
} from './api';

const TEXTS = {
  en: {
    title: 'Folders and tags',
    folders: 'Folders',
    tags: 'Tags',
    newFolder: 'New folder',
    newTag: 'New tag',
    add: 'Add',
    name: 'Name',
    save: 'Save name',
    remove: 'Delete',
    confirm: 'Confirm delete',
    denied: 'You do not have permission to change folders and tags.',
    stale: 'The list changed. It is loaded again.',
    failed: 'The change failed.',
  },
  tr: {
    title: 'Klasör ve etiketler',
    folders: 'Klasörler',
    tags: 'Etiketler',
    newFolder: 'Yeni klasör',
    newTag: 'Yeni etiket',
    add: 'Ekle',
    name: 'Ad',
    save: 'Adı kaydet',
    remove: 'Sil',
    confirm: 'Silmeyi onayla',
    denied: 'Klasör ve etiket değiştirme yetkiniz yok.',
    stale: 'Liste değişti, yeniden yüklendi.',
    failed: 'Değişiklik yapılamadı.',
  },
};

type Texts = (typeof TEXTS)['en'];
type Item = { id: string; name: string; version: number };
type Kind = 'folder' | 'tag';
type Failure = 'denied' | 'stale' | 'failed';

function apiFor(kind: Kind) {
  return kind === 'folder'
    ? { create: createFolder, update: updateFolder, remove: deleteFolder }
    : { create: createTag, update: updateTag, remove: deleteTag };
}

function failureOf(error: unknown): Failure {
  const status = error instanceof ApiError ? error.status : null;
  if (status === 403) return 'denied';
  if (status === 409 || status === 412) return 'stale';
  return 'failed';
}

function Row({
  item,
  texts,
  busy,
  onRename,
  onRemove,
}: {
  item: Item;
  texts: Texts;
  busy: boolean;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [asked, setAsked] = useState(false);
  const next = name.trim();
  return (
    <li>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (next && next !== item.name) onRename(next);
        }}
      >
        <input
          aria-label={`${texts.name}: ${item.name}`}
          value={name}
          maxLength={100}
          disabled={busy}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" disabled={busy || !next || next === item.name}>
          {texts.save}
        </button>
        <button type="button" disabled={busy} onClick={() => (asked ? onRemove() : setAsked(true))}>
          {asked ? texts.confirm : texts.remove}
        </button>
      </form>
    </li>
  );
}

function AddForm({
  label,
  texts,
  busy,
  onAdd,
}: {
  label: string;
  texts: Texts;
  busy: boolean;
  onAdd: (name: string) => Promise<boolean>;
}) {
  const [name, setName] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const next = name.trim();
    if (!next) return;
    void onAdd(next).then((done) => {
      if (done) setName('');
    });
  };
  return (
    <form onSubmit={submit}>
      <input
        aria-label={label}
        placeholder={label}
        value={name}
        maxLength={100}
        disabled={busy}
        onChange={(event) => setName(event.target.value)}
      />
      <button type="submit" disabled={busy || !name.trim()}>
        {texts.add}
      </button>
    </form>
  );
}

/** E11: create, rename and delete the recipe folders and tags of the workspace. */
export function OrganizationManager({
  workspaceId,
  onChanged,
}: {
  workspaceId: string;
  onChanged: () => void;
}) {
  const texts = resolveLocale().toLowerCase().startsWith('tr') ? TEXTS.tr : TEXTS.en;
  const [open, setOpen] = useState(false);
  const [lists, setLists] = useState<{ folder: Item[]; tag: Item[] }>({ folder: [], tag: [] });
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    Promise.all([
      listFolders(workspaceId, { limit: 200 }, controller.signal),
      listTags(workspaceId, { limit: 200 }, controller.signal),
    ]).then(
      ([folders, tags]) => {
        if (!controller.signal.aborted) setLists({ folder: folders.items, tag: tags.items });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setFailure(failureOf(error));
      },
    );
    return () => controller.abort();
  }, [workspaceId, open, reload]);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setFailure(null);
    try {
      await action();
      setReload((value) => value + 1);
      onChanged();
      return true;
    } catch (error) {
      const next = failureOf(error);
      setFailure(next);
      if (next === 'stale') setReload((value) => value + 1);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function section(kind: Kind, heading: string, addLabel: string) {
    return (
      <section aria-label={heading}>
        <h3>{heading}</h3>
        <ul>
          {lists[kind].map((item) => (
            <Row
              // A new version resets the typed name and the delete question.
              key={`${item.id}:${item.version}`}
              item={item}
              texts={texts}
              busy={busy}
              onRename={(name) =>
                void run(() =>
                  apiFor(kind).update(workspaceId, item.id, { name }, `"${item.version}"`),
                )
              }
              onRemove={() =>
                void run(() => apiFor(kind).remove(workspaceId, item.id, `"${item.version}"`))
              }
            />
          ))}
        </ul>
        <AddForm
          label={addLabel}
          texts={texts}
          busy={busy}
          onAdd={(name) =>
            run(() => apiFor(kind).create(workspaceId, { name }, crypto.randomUUID()))
          }
        />
      </section>
    );
  }

  return (
    <div className="recipe-list__organization">
      <button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {texts.title}
      </button>
      {open && (
        <>
          {failure && <p role="alert">{texts[failure]}</p>}
          {section('folder', texts.folders, texts.newFolder)}
          {section('tag', texts.tags, texts.newTag)}
        </>
      )}
    </div>
  );
}
