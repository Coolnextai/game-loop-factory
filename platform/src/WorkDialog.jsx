import { published } from '../../src/act/release.js';
import { useEffect, useRef, useState } from 'react';
import { Btn } from './ui.jsx';
import { createWork, MAX_FILE, workFile } from './works.js';
import { importFile, snapshotFor, studioStore } from './useChat.js';

const TITLE = { copy: '另存为我的作品', import: '导入作品', export: '导出作品', brief: '创作方向' };
export const buildId = async () => fetch(published('act/build.json')).then((r) => r.json()).then((b) => b.commit || '').catch(() => '');

export function WorkDialog({ mode, p, chat, close, open }) {
  const ref = useRef(null);
  const [name, setName] = useState(`${p.name.slice(0, 30)} · 副本`);
  const [brief, setBrief] = useState(chat.direction);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { ref.current.showModal(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (mode === 'brief') {
        const saved = await chat.brief(brief);
        if (saved.why) throw new Error(saved.why);
      } else if (mode === 'import') {
        if (!file || file.size > MAX_FILE) throw new Error('请选择 3 MB 以内的作品文件。');
        const data = await importFile(await file.text());
        if (data.why) throw new Error(data.why);
        const result = createWork(studioStore, data.base, data.name, data.game, { imported: true, build: data.build });
        if (result.why) throw new Error(result.why);
        open(result.work.id);
      } else {
        const [data, build] = await Promise.all([snapshotFor(p), buildId()]);
        if (data.why) throw new Error(data.why);
        if (mode === 'copy') {
          const result = createWork(studioStore, p.base || p.id, name, data.game, { source: data.source, build });
          if (result.why) throw new Error(result.why);
          open(result.work.id);
        } else {
          const r = workFile(p, data.game, build);
          if (r.why) throw new Error(r.why);
          const a = document.createElement('a');
          a.href = URL.createObjectURL(new Blob([r.body], { type: 'application/json' }));
          a.download = `${p.name.replace(/[\\/:*?"<>|]/g, '-')}.glf.json`;
          a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
        }
      }
      close();
    } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <dialog className="workdialog" ref={ref} aria-labelledby="work-title" onCancel={(e) => { e.preventDefault(); if (!busy) close(); }}>
      <form onSubmit={submit}>
        <h3 id="work-title">{TITLE[mode]}</h3>
        {mode === 'copy' && <><p>从当前版本开始，单独保存之后的修改和游玩进度。</p>
          <label>作品名称<input required maxLength={36} value={name} onChange={(e) => setName(e.target.value)} /></label></>}
        {mode === 'import' && <><p>先检查关卡和通关条件，成功后作为新作品打开。已有作品会保留。</p>
          <input type="file" aria-label="选择作品文件" required accept=".json" onChange={(e) => setFile(e.target.files[0])} /></>}
        {mode === 'export' && <p>下载「{p.name}」当前版本的完整游戏数据，换设备可导入。聊天、密钥和玩家进度留在本机。</p>}
        {mode === 'brief' && <><p>写下想保留的体验，之后每次聊天都会参考。你随时可以改。这里不会直接改游戏。</p>
          <textarea aria-label="创作方向" rows={5} maxLength={800} placeholder="比如，保留第一人称和夸张的冰冻效果" value={brief} onChange={(e) => setBrief(e.target.value)} /></>}
        {error && <p role="alert">{error}</p>}
        <div className="dialogfoot">
          <Btn type="button" disabled={busy} onClick={close}>取消</Btn>
          <Btn type="submit" kind="primary" disabled={busy}>{busy ? '正在处理…' : ({ copy: '另存并打开', import: '检查并导入', export: '下载作品', brief: '保存方向' })[mode]}</Btn>
        </div>
      </form>
    </dialog>
  );
}
