/**
 * dsh-moonpet — browser module (the piece that has the DSH client context).
 *
 * Two jobs:
 *   1. "Take me to the approval": the widget POSTs
 *      `/dsh-moonpet/api/jump {sessionId}`, the host broadcasts
 *      `event: jump` on its SSE stream, and this module opens that session with
 *      `uiWorkspace.openSession(sessionId)` and scrolls the approval card in.
 *   2. A MoonPet page inside DSH Settings (`settings.section` slot): the main
 *      switches (state linkage, size, volume,
 *      character) plus character-pack management (zip import / GitHub
 *      owner/repo). It talks to the same HTTP API the floating panel uses.
 */
;(function () {
  'use strict'
  if (typeof window === 'undefined' || !window.__ModuleLoader__ || typeof window.__ModuleLoader__.load !== 'function') return

  window.__ModuleLoader__.load({
    id: 'dsh-moonpet',
    factory(require) {
      const React = require('react')
      const h = React.createElement
      const useState = React.useState
      const useEffect = React.useEffect

      const api = (path, init) => fetch(`/dsh-moonpet${path}`, init).then((res) => res.json())

      function Row(props) {
        return h('label', { style: { display: 'flex', alignItems: 'center', gap: '12px', padding: '10px 0', justifyContent: 'space-between' } },
          h('span', { style: { fontSize: '13px' } }, props.label),
          props.children)
      }

      function MoonPetSettings() {
        const [boot, setBoot] = useState(null)
        const [status, setStatus] = useState('')
        const [repo, setRepo] = useState('')
        const [busy, setBusy] = useState(false)

        const load = () => api('/api/bootstrap').then((data) => { if (data && data.ok) setBoot(data) }).catch(() => {})
        useEffect(() => { load() }, [])

        const config = boot ? boot.config || {} : {}
        const packs = boot && boot.packs ? boot.packs.spritePacks || [] : []
        const en = config.uiLang === 'en'
        const L = (zh, enText) => (en ? enText : zh)

        async function patch(change) {
          try {
            setStatus(en ? 'Saving…' : '保存中…')
            const res = await api('/api/config', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(change) })
            if (res && res.ok) {
              setBoot((prev) => (prev ? { ...prev, config: res.config || { ...prev.config, ...change } } : prev))
              setStatus('')
              load()
            } else setStatus((en ? 'Save failed: ' : '保存失败：') + ((res && res.error) || (en ? 'unknown error' : '未知错误')))
          } catch (err) { setStatus(`保存失败：${String((err && err.message) || err)}`) }
        }

        async function importZip(event) {
          const file = event.target.files && event.target.files[0]
          event.target.value = ''
          if (!file) return
          setBusy(true); setStatus((en ? 'Importing ' : '正在导入 ') + file.name + '…')
          try {
            const res = await api(`/packs/import?name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file })
            if (res && res.ok) { setStatus(`已导入 ${res.pack.displayName || res.pack.id}（${res.pack.spriteCount} 张立绘）`); await patch({ spritePack: res.pack.id, spriteFile: '' }) } else setStatus(`导入失败：${(res && res.error) || '未知错误'}`)
          } catch (err) { setStatus(`导入失败：${String((err && err.message) || err)}`) }
          setBusy(false)
        }

        async function registerRepo(event) {
          event.preventDefault()
          const value = repo.trim()
          if (!value) { setStatus(en ? 'Enter owner/repo' : '请填写 owner/repo'); return }
          setBusy(true); setStatus(`正在登记 ${value}…`)
          try {
            const res = await api('/packs/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ repo: value }) })
            if (res && res.ok) { setStatus(`已登记 ${res.pack.repo} → ${res.pack.displayName || res.pack.id}`); setRepo(''); load() } else setStatus(`登记失败：${(res && res.error) || '未知错误'}`)
          } catch (err) { setStatus(`登记失败：${String((err && err.message) || err)}`) }
          setBusy(false)
        }

        if (!boot) return h('div', { style: { padding: '16px', fontSize: '13px', opacity: 0.7 } }, en ? 'Loading MoonPet settings…' : '正在读取 MoonPet 设置…')

        return h('div', { style: { padding: '4px 0 24px', maxWidth: '640px', fontSize: '13px' } },
          h('h2', { style: { fontSize: '16px', margin: '0 0 4px' } }, en ? 'MoonPet' : 'MoonPet 月伴'),
          h('p', { style: { opacity: 0.7, margin: '0 0 12px' } }, L('设置保存在 MoonPet 自己的配置里；这里与宠物面板里改的是同一份。', 'Stored in MoonPet\'s own config — the same settings the pet panel edits.')),

          h(Row, { label: L('状态联动（跟随思考、执行、完成切换表情）', 'Follow status (thinking, tool use, completion)') },
            h('input', { type: 'checkbox', checked: config.petEnabled !== false, onChange: (e) => patch({ petEnabled: e.target.checked }) })),
          h(Row, { label: L('界面语言（设置面板 / 状态 / 提示）', 'Interface language (settings / status / notices)') },
            h('select', { value: config.uiLang === 'en' ? 'en' : 'zh', onChange: (e) => patch({ uiLang: e.target.value === 'en' ? 'en' : 'zh' }), style: { minWidth: '140px' } },
              h('option', { value: 'zh' }, '中文'),
              h('option', { value: 'en' }, 'English'))),
          h(Row, { label: L(`宠物大小：${config.scale || 5} / 10`, `Pet size: ${config.scale || 5} / 10`) },
            h('input', { type: 'range', min: 1, max: 10, step: 1, value: config.scale || 5, onChange: (e) => patch({ scale: Number(e.target.value) }) })),
          h(Row, { label: L(`音量：${Math.round((config.volume ?? 0.5) * 100)}%`, `Volume: ${Math.round((config.volume ?? 0.5) * 100)}%`) },
            h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: config.volume ?? 0.5, onChange: (e) => patch({ volume: Number(e.target.value) }) })),
          h(Row, { label: L('角色', 'Character') },
            h('select', { value: config.spritePack || '', onChange: (e) => patch({ spritePack: e.target.value, spriteFile: '' }), style: { minWidth: '180px' } },
              packs.map((p) => h('option', { key: p.id, value: p.id }, en ? `${p.nameEn || p.name} (${p.spriteCount})` : `${p.name}（${p.spriteCount}）`)))),

          h('hr', { style: { border: 0, borderTop: '1px solid rgba(127,127,127,0.25)', margin: '16px 0' } }),
          h('h3', { style: { fontSize: '14px', margin: '0 0 8px' } }, L('角色包', 'Character packs')),
          h(Row, { label: L('导入 .zip 角色包', 'Import a .zip character pack') },
            h('input', { type: 'file', accept: '.zip,application/zip', disabled: busy, onChange: importZip })),
          h('form', { onSubmit: registerRepo, style: { display: 'flex', gap: '8px', marginTop: '8px' } },
            h('input', { value: repo, placeholder: en ? 'GitHub repo owner/repo' : 'GitHub 仓库 owner/repo', disabled: busy, onChange: (e) => setRepo(e.target.value), style: { flex: 1, minWidth: 0, padding: '6px 8px' } }),
            h('button', { type: 'submit', disabled: busy, style: { padding: '6px 14px' } }, L('登记仓库', 'Register repo'))),
          h('div', { style: { opacity: 0.65, fontSize: '12px', marginTop: '8px' } }, L('zip 内放 sprites/ 与 pet.json（或 pack.json）即可；仓库登记会下载仓库里 pack.json / pet.json 与 sprites/ 到本地角色包目录。', 'A zip needs sprites/ and pet.json (or pack.json). Registering a repo downloads its pack.json / pet.json and sprites/ into your local packs folder.')),
          status ? h('div', { style: { marginTop: '10px', padding: '8px 10px', borderRadius: '6px', background: 'rgba(127,127,127,0.15)' } }, status) : null)
      }

      return {
        apply(ctx) {
          let lastSeq = 0
          let source = null
          let disposed = false

          function revealApproval() {
            try { window.focus() } catch { /* not allowed in this frame */ }
            const scroll = () => {
              try {
                const card = document.querySelector('[data-approval], [data-slot="conversation.approval.card"], [class*="approval" i][class*="card" i]')
                if (card && typeof card.scrollIntoView === 'function') card.scrollIntoView({ block: 'center', behavior: 'smooth' })
              } catch { /* purely cosmetic */ }
            }
            if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => requestAnimationFrame(scroll))
            else scroll()
          }

          function openSession(sessionId) {
            if (disposed || !sessionId) return false
            let workspace = null
            try { workspace = ctx.get ? ctx.get('uiWorkspace') : ctx.uiWorkspace } catch { workspace = null }
            if (!workspace || typeof workspace.openSession !== 'function') return false
            try {
              workspace.openSession(sessionId)
              revealApproval()
              return true
            } catch (err) {
              console.warn('[dsh-moonpet] openSession failed:', err)
              return false
            }
          }

          window.__dshMoonPetClient = { version: 1, openSession }

          try {
            source = new EventSource('/dsh-moonpet/api/events')
            source.addEventListener('jump', (message) => {
              try {
                const data = JSON.parse(message.data)
                if (!data || typeof data.sessionId !== 'string' || !data.sessionId) return
                if (Number(data.seq) && Number(data.seq) <= lastSeq) return
                lastSeq = Number(data.seq) || lastSeq
                openSession(data.sessionId)
              } catch { /* malformed event: ignore */ }
            })
          } catch { /* EventSource unavailable: nothing to follow */ }

          // Settings page contribution. `slots` may arrive later than this
          // module, so register when the service is available.
          function registerSettings(slots) {
            if (!slots || typeof slots.register !== 'function') return
            try {
              slots.inject('settings.section', () => slots.register({
                name: 'settings.section', id: 'moonpet', order: 60, label: () => 'MoonPet',
              }, MoonPetSettings))
            } catch (err) { console.warn('[dsh-moonpet] settings section failed:', err) }
          }
          try {
            if (typeof ctx.inject === 'function') {
              ctx.inject(['slots'], (scope) => { registerSettings((scope.get ? scope.get('slots') : null) || scope.slots) })
            } else {
              registerSettings(ctx.get ? ctx.get('slots') : ctx.slots)
            }
          } catch (err) { console.warn('[dsh-moonpet] settings registration skipped:', err) }

          ctx.effect(() => () => {
            disposed = true
            if (source) { try { source.close() } catch { /* ignore */ } source = null }
            if (window.__dshMoonPetClient && window.__dshMoonPetClient.openSession === openSession) delete window.__dshMoonPetClient
          })
        },
      }
    },
  })
})()
