/* =====================================================================
   UniHub Student Expense & Budget Tracker: Alpine.js component logic
   Load this BEFORE Alpine (Alpine itself must use "defer").
   Usage in markup:  <section x-data="expenseTracker()"> ... </section>
   Data is stored in localStorage under "unihub-budget-v1".
   ===================================================================== */
(function () {
  'use strict';
  var KEY = 'unihub-budget-v1';

  // Full class names are written out so Tailwind's CDN can see them.
  var CATS = [
    { id: 'food', label: 'Food & Canteen', icon: 'utensils', hex: '#fb923c', bar: 'bg-orange-400', badge: 'border-orange-400/30 bg-orange-400/15 text-orange-300', chip: 'bg-orange-400/15 text-orange-300' },
    { id: 'rent', label: 'Boarding & Rent', icon: 'home', hex: '#38bdf8', bar: 'bg-sky-400', badge: 'border-sky-400/30 bg-sky-400/15 text-sky-300', chip: 'bg-sky-400/15 text-sky-300' },
    { id: 'print', label: 'Printouts & Stationery', icon: 'printer', hex: '#a78bfa', bar: 'bg-violet-400', badge: 'border-violet-400/30 bg-violet-400/15 text-violet-300', chip: 'bg-violet-400/15 text-violet-300' },
    { id: 'transport', label: 'Transport', icon: 'bus', hex: '#fbbf24', bar: 'bg-amber-400', badge: 'border-amber-400/30 bg-amber-400/15 text-amber-300', chip: 'bg-amber-400/15 text-amber-300' },
    { id: 'fun', label: 'Entertainment', icon: 'film', hex: '#f472b6', bar: 'bg-pink-400', badge: 'border-pink-400/30 bg-pink-400/15 text-pink-300', chip: 'bg-pink-400/15 text-pink-300' },
    { id: 'other', label: 'Other', icon: 'tag', hex: '#94a3b8', bar: 'bg-slate-400', badge: 'border-slate-400/30 bg-slate-400/15 text-slate-300', chip: 'bg-slate-400/15 text-slate-300' }
  ];

  // Lucide icon paths (inline, so no extra library is needed).
  var ICONS = {
    utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
    home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect width="12" height="8" x="6" y="14"/>',
    bus: '<path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2 0-.4-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>',
    film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
    tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    banknote: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
    receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
    pencil: '<path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>'
  };

  var pad = function (n) { return String(n).padStart(2, '0'); };
  var todayStr = function () { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var lastId = 0;
  var uid = function () { lastId = Math.max(Date.now(), lastId + 1); return String(lastId); };   // unique timestamp id
  var cents = function (n) { return Math.round(n * 100); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var fmt = function (n) { return 'LKR ' + (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var loadScript = function (src) { return new Promise(function (res, rej) { var s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = function () { rej(new Error('Could not load ' + src)); }; document.head.append(s); }); };

  function component() {
    return {
      categories: CATS,
      expenses: [],
      budgets: {},                       // { 'YYYY-MM': amount }
      month: todayStr().slice(0, 7),
      form: { title: '', amount: '', category: 'food', date: todayStr() },
      errors: {},
      q: '', filterCat: 'all',
      showBudget: false, budgetDraft: '', budgetErr: '',
      toast: { msg: '', undo: null }, tmr: null, busy: '',
      clearArmed: false, clearTmr: null,
      showEdit: false, draft: { id: '', title: '', amount: '', category: 'food', date: '' }, editErrors: {},

      // ---------- lifecycle & storage ----------
      init: function () {
        var self = this; this.load();
        this._onStorage = function (ev) { if (ev.key === KEY) self.load(); };   // another tab changed the data: reload it instead of overwriting it later
        window.addEventListener('storage', this._onStorage);
      },
      destroy: function () { window.removeEventListener('storage', this._onStorage); clearTimeout(this.clearTmr); },
      load: function () {
        try {
          var d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (!d) { this.expenses = []; this.budgets = {}; return; }
          this.expenses = (Array.isArray(d.expenses) ? d.expenses : []).filter(function (e) { return e && typeof e.amount === 'number' && e.amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(e.date); });
          this.budgets = d.budgets && typeof d.budgets === 'object' ? d.budgets : {};
          var seen = {}, fixed = false;   // make sure every expense has its own id
          this.expenses.forEach(function (e) { if (e.id == null || e.id === '' || seen[e.id]) { e.id = uid(); fixed = true; } e.id = String(e.id); seen[e.id] = 1; });
          if (fixed) this.save();
        } catch (e) { /* corrupted data: start fresh */ }
      },
      save: function () {
        try { localStorage.setItem(KEY, JSON.stringify({ expenses: this.expenses, budgets: this.budgets })); if (JSON.parse(localStorage.getItem(KEY)).expenses.length !== this.expenses.length) throw new Error('verify'); }
        catch (e) { this.notify('Could not save: browser storage is full or blocked.'); }
      },
      notify: function (msg, undo) {
        var self = this; clearTimeout(this.tmr); this.toast = { msg: msg, undo: undo || null };
        this.tmr = setTimeout(function () { self.toast = { msg: '', undo: null }; }, 5000);
      },

      // ---------- helpers used by the markup ----------
      fmt: fmt,
      icon: function (name, cls) { return '<svg class="' + (cls || 'h-4 w-4') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>'; },
      catOf: function (id) { return CATS.find(function (c) { return c.id === id; }) || CATS[CATS.length - 1]; },
      niceDate: function (s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' }); },
      get monthLabel() { var p = this.month.split('-'); return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }); },
      shiftMonth: function (n) { var p = this.month.split('-'), d = new Date(+p[0], +p[1] - 1 + n, 1); this.month = d.getFullYear() + '-' + pad(d.getMonth() + 1); },

      // ---------- money maths (done in cents to avoid float drift) ----------
      get monthExpenses() { var m = this.month; return this.expenses.filter(function (e) { return e.date.slice(0, 7) === m; }); },
      get income() { return Number(this.budgets[this.month]) || 0; },
      get hasBudget() { return this.income > 0; },
      get spent() { return this.monthExpenses.reduce(function (a, e) { return a + cents(e.amount); }, 0) / 100; },
      get remaining() { return (cents(this.income) - cents(this.spent)) / 100; },
      get usedPct() { return this.hasBudget ? Math.round(this.spent / this.income * 100) : 0; },
      get health() { if (!this.hasBudget) return 'unset'; if (this.remaining < 0) return 'over'; if (this.remaining < this.income * 0.1) return 'low'; return 'ok'; },
      get tone() {
        var t = {
          ok: { text: 'text-emerald-400', box: 'border-emerald-400/30 bg-emerald-400/10', bar: 'bg-emerald-400', msg: 'On track. Keep it up' },
          low: { text: 'text-red-400', box: 'border-red-400/30 bg-red-400/10', bar: 'bg-red-400', msg: 'Low balance. Slow down spending' },
          over: { text: 'text-red-400', box: 'border-red-400/30 bg-red-400/10', bar: 'bg-red-400', msg: 'Over budget by ' + fmt(-this.remaining) },
          unset: { text: 'text-slate-300', box: 'border-white/10 bg-slate-400/10', bar: 'bg-slate-400', msg: 'Set a budget to see your balance' }
        };
        return t[this.health];
      },
      get prevBudget() { var p = this.month.split('-'), d = new Date(+p[0], +p[1] - 2, 1); return Number(this.budgets[d.getFullYear() + '-' + pad(d.getMonth() + 1)]) || 0; },

      // ---------- category breakdown ----------
      get breakdown() {
        var self = this, total = cents(this.spent);
        return CATS.map(function (c) {
          var rows = self.monthExpenses.filter(function (e) { return e.category === c.id; }), sum = rows.reduce(function (a, e) { return a + cents(e.amount); }, 0);
          return Object.assign({}, c, { total: sum / 100, count: rows.length, pct: total ? sum / total * 100 : 0, ofBudget: self.hasBudget ? Math.round(sum / 100 / self.income * 100) : null });
        }).filter(function (c) { return c.total > 0; }).sort(function (a, b) { return b.total - a.total; });
      },
      get topLeak() { return this.breakdown[0] || null; },
      get donutSvg() {
        var off = 0; return this.breakdown.map(function (s) {
          var p = Math.max(0, s.pct - (this.length > 1 ? 0.6 : 0)), out = '<circle cx="21" cy="21" r="15.915" fill="none" stroke="' + s.hex + '" stroke-width="5" stroke-dasharray="' + p.toFixed(2) + ' ' + (100 - p).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '"/>';
          off += s.pct; return out;
        }, this.breakdown).join('');
      },

      // ---------- transactions ----------
      get filtered() {
        var q = this.q.trim().toLowerCase(), cat = this.filterCat, self = this;
        return this.monthExpenses.filter(function (e) {
          if (cat !== 'all' && e.category !== cat) return false;
          return !q || e.title.toLowerCase().indexOf(q) > -1 || self.catOf(e.category).label.toLowerCase().indexOf(q) > -1 || String(e.amount).indexOf(q) > -1;
        }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt; });
      },
      get filteredTotal() { return this.filtered.reduce(function (a, e) { return a + cents(e.amount); }, 0) / 100; },
      get filtersActive() { return this.q.trim() !== '' || this.filterCat !== 'all'; },
      clearFilters: function () { this.q = ''; this.filterCat = 'all'; },

      add: function () {
        var title = this.form.title.trim(), amount = Math.round(parseFloat(this.form.amount) * 100) / 100, err = {};
        if (!title) err.title = 'Enter a description.';
        if (!(amount > 0)) err.amount = 'Enter an amount above 0.'; else if (amount > 1e9) err.amount = 'That amount looks too large.';
        if (!this.form.date) err.date = 'Pick a date.';
        this.errors = err; if (Object.keys(err).length) return;
        this.expenses.push({ id: uid(), title: title.slice(0, 80), amount: amount, category: this.form.category, date: this.form.date, createdAt: Date.now() });
        this.month = this.form.date.slice(0, 7); this.clearFilters(); this.save();
        var me = this; this.busy = 'loading'; setTimeout(function () { me.busy = 'done'; }, 380); setTimeout(function () { me.busy = ''; }, 1600);
        this.form.title = ''; this.form.amount = ''; this.notify('Added ' + fmt(amount) + ' to ' + this.catOf(this.form.category).label + '.');
        if (this.$refs && this.$refs.title) this.$refs.title.focus();
      },
      remove: function (id) {
        // Delete by unique id only (never by array position). String() keeps it safe if an id was stored as a number.
        var key = String(id), gone = this.expenses.filter(function (e) { return String(e.id) === key; });
        if (!gone.length) return;
        var self = this, restore = gone.slice();
        this.expenses = this.expenses.filter(function (e) { return String(e.id) !== key; });
        this.save();   // written to localStorage immediately, even when the list is now empty ([] is stored, nothing is re-seeded)
        this.notify('Deleted "' + gone[0].title + '".', function () {
          restore.forEach(function (g) { if (!self.expenses.some(function (e) { return String(e.id) === String(g.id); })) self.expenses.push(g); });
          self.save(); self.toast = { msg: '', undo: null };
        });
      },

      // Trash button: read the id from the button's data-id attribute (no ids inside inline strings)
      removeBtn: function (ev) {
        var el = ev && ev.currentTarget && ev.currentTarget.closest ? ev.currentTarget.closest('[data-id]') : null;
        if (el) this.remove(el.getAttribute('data-id'));
      },
      // Two-step "Clear all": the first click arms it, the second (within 4 s) deletes every transaction. Undo restores them.
      clearAll: function () {
        var self = this; if (!this.expenses.length) return;
        if (!this.clearArmed) { this.clearArmed = true; clearTimeout(this.clearTmr); this.clearTmr = setTimeout(function () { self.clearArmed = false; }, 4000); return; }
        clearTimeout(this.clearTmr); this.clearArmed = false;
        var all = this.expenses.slice(); this.expenses = []; this.save();   // saves [] – the list stays empty
        this.notify('Deleted all ' + all.length + ' transactions.', function () { self.expenses = all; self.save(); self.toast = { msg: '', undo: null }; });
      },

      // ---------- edit an expense ----------
      openEdit: function (e) {
        var self = this; this.draft = { id: e.id, title: e.title, amount: String(e.amount), category: e.category, date: e.date };
        this.editErrors = {}; this.showEdit = true; this.$nextTick(function () { if (self.$refs.editTitle) self.$refs.editTitle.focus(); });
      },
      closeEdit: function () { this.showEdit = false; this.editErrors = {}; },
      saveEdit: function () {
        var d = this.draft, title = String(d.title || '').trim(), amount = Math.round(parseFloat(d.amount) * 100) / 100, err = {};
        if (!title) err.title = 'Enter a description.';
        if (!(amount > 0)) err.amount = 'Enter an amount above 0.'; else if (amount > 1e9) err.amount = 'That amount looks too large.';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date || '')) err.date = 'Pick a date.';
        this.editErrors = err; if (Object.keys(err).length) return;
        var i = this.expenses.findIndex(function (e) { return String(e.id) === String(d.id); }); if (i < 0) { this.closeEdit(); return; }
        var before = Object.assign({}, this.expenses[i]), self = this, cat = CATS.some(function (c) { return c.id === d.category; }) ? d.category : 'other';
        Object.assign(this.expenses[i], { title: title.slice(0, 80), amount: amount, category: cat, date: d.date, updatedAt: Date.now() });
        this.month = d.date.slice(0, 7); this.save(); this.closeEdit();
        this.notify('Updated "' + title.slice(0, 80) + '".', function () { var j = self.expenses.findIndex(function (e) { return String(e.id) === String(before.id); }); if (j > -1) { self.expenses[j] = before; self.save(); } self.toast = { msg: '', undo: null }; });
      },

      // ---------- budget modal ----------
      openBudget: function () { var self = this; this.budgetDraft = this.income || ''; this.budgetErr = ''; this.showBudget = true; this.$nextTick(function () { if (self.$refs.budgetInput) self.$refs.budgetInput.focus(); }); },
      clearBudget: function () {
        var m = this.month, prev = this.budgets[m], self = this; if (!prev) return;
        delete this.budgets[m]; this.save(); this.showBudget = false;
        this.notify('Budget for ' + this.monthLabel + ' removed.', function () { self.budgets[m] = prev; self.save(); self.toast = { msg: '', undo: null }; });
      },
      saveBudget: function () {
        var v = Math.round(parseFloat(this.budgetDraft) * 100) / 100;
        if (!(v > 0)) { this.budgetErr = 'Enter an amount above 0.'; return; }
        this.budgets[this.month] = v; this.save(); this.showBudget = false; this.notify('Budget for ' + this.monthLabel + ' set to ' + fmt(v) + '.');
      },

      // ---------- PDF export ----------
      reportData: function () {
        var rows = this.monthExpenses.slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt; });
        return { rows: rows, label: this.monthLabel, generated: new Date().toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' }) };
      },
      exportPdf: async function () {
        var r = this.reportData(); if (!r.rows.length && !this.hasBudget) return this.notify('Nothing to export for ' + r.label + ' yet.');
        var latin = !/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d]/.test(r.rows.map(function (e) { return e.title; }).join(''));
        if (!latin) return this.printReport(r);   // jsPDF's built-in fonts can't draw Sinhala/Tamil; the print dialog can
        try {
          if (!window.jspdf) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js');
          if (!window.jspdf.jsPDF.API.autoTable) await loadScript('https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js');
        } catch (e) { return this.printReport(r); }
        var self = this, doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
        doc.setFillColor(17, 17, 20); doc.rect(0, 0, W, 92, 'F'); doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(21); doc.text('Expense & Budget Report', 40, 44);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(11); doc.setTextColor(200); doc.text(r.label + '   |   Generated ' + r.generated, 40, 68);
        var good = this.remaining >= 0 && this.health !== 'low';
        doc.autoTable({
          startY: 116, theme: 'plain', styles: { fontSize: 11, cellPadding: 7 }, columnStyles: { 0: { textColor: 90 }, 1: { halign: 'right', fontStyle: 'bold' } },
          body: [['Total budget / income', this.hasBudget ? fmt(this.income) : 'Not set'], ['Total expenses', fmt(this.spent)], ['Remaining balance', fmt(this.remaining)], ['Budget used', this.hasBudget ? this.usedPct + '%' : '-']],
          didParseCell: function (h) { if (h.section === 'body' && h.row.index === 2 && h.column.index === 1) h.cell.styles.textColor = good ? [16, 140, 90] : [200, 40, 40]; }
        });
        doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(20); doc.text('Where the money went', 40, doc.lastAutoTable.finalY + 28);
        doc.autoTable({
          startY: doc.lastAutoTable.finalY + 38, head: [['Category', 'Items', 'Amount', '% of spending']], theme: 'striped', headStyles: { fillColor: [17, 17, 20] }, columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
          body: this.breakdown.length ? this.breakdown.map(function (c) { return [c.label, c.count, fmt(c.total), c.pct.toFixed(1) + '%']; }) : [['No expenses recorded', '', '', '']]
        });
        doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text('Transactions', 40, doc.lastAutoTable.finalY + 28);
        doc.autoTable({
          startY: doc.lastAutoTable.finalY + 38, head: [['Date', 'Description', 'Category', 'Amount']], theme: 'striped', headStyles: { fillColor: [17, 17, 20] }, columnStyles: { 3: { halign: 'right' } },
          body: r.rows.map(function (e) { return [self.niceDate(e.date), e.title, self.catOf(e.category).label, fmt(e.amount)]; }),
          foot: [['', '', 'Total', fmt(this.spent)]], footStyles: { fillColor: [235, 235, 240], textColor: 20, fontStyle: 'bold' }, showFoot: 'lastPage'
        });
        var n = doc.getNumberOfPages(); for (var i = 1; i <= n; i++) { doc.setPage(i); doc.setFontSize(9); doc.setTextColor(140); doc.text('UniHub  |  Page ' + i + ' of ' + n, W / 2, H - 22, { align: 'center' }); }
        doc.save('UniHub-Expenses-' + this.month + '.pdf'); this.notify('PDF summary downloaded.');
      },
      printReport: function (r) {
        var self = this, rows = r.rows.map(function (e) { return '<tr><td>' + esc(self.niceDate(e.date)) + '</td><td>' + esc(e.title) + '</td><td>' + esc(self.catOf(e.category).label) + '</td><td class="r">' + fmt(e.amount) + '</td></tr>'; }).join('');
        var cats = this.breakdown.map(function (c) { return '<tr><td>' + esc(c.label) + '</td><td class="r">' + c.count + '</td><td class="r">' + fmt(c.total) + '</td><td class="r">' + c.pct.toFixed(1) + '%</td></tr>'; }).join('');
        var html = '<!doctype html><meta charset="utf-8"><title>Expense report ' + esc(r.label) + '</title><style>body{font:14px system-ui,sans-serif;color:#111;margin:32px}h1{margin:0}p{color:#666}table{width:100%;border-collapse:collapse;margin:8px 0 24px}th,td{padding:7px 10px;border-bottom:1px solid #ddd;text-align:left}th{background:#111;color:#fff}.r{text-align:right}.sum td{font-size:15px}.bad{color:#c62828}.ok{color:#0a7a4f}</style>' +
          '<h1>Expense &amp; Budget Report</h1><p>' + esc(r.label) + ' &middot; generated ' + esc(r.generated) + '</p><table class="sum"><tr><td>Total budget / income</td><td class="r"><b>' + (this.hasBudget ? fmt(this.income) : 'Not set') + '</b></td></tr><tr><td>Total expenses</td><td class="r"><b>' + fmt(this.spent) + '</b></td></tr><tr><td>Remaining balance</td><td class="r ' + (this.remaining >= 0 ? 'ok' : 'bad') + '"><b>' + fmt(this.remaining) + '</b></td></tr></table>' +
          '<h3>Where the money went</h3><table><tr><th>Category</th><th class="r">Items</th><th class="r">Amount</th><th class="r">% of spending</th></tr>' + cats + '</table><h3>Transactions</h3><table><tr><th>Date</th><th>Description</th><th>Category</th><th class="r">Amount</th></tr>' + rows + '<tr><td colspan="3"><b>Total</b></td><td class="r"><b>' + fmt(this.spent) + '</b></td></tr></table>';
        var w = window.open('', '_blank'); if (!w) return this.notify('Allow pop-ups to export, then try again.');
        w.document.write(html); w.document.close(); w.focus(); setTimeout(function () { w.print(); }, 350);
        this.notify('Choose "Save as PDF" in the print dialog.');
      }
    };
  }

  function register() { window.Alpine.data('expenseTracker', component); }
  if (window.Alpine) register(); else document.addEventListener('alpine:init', register);
  window.__expenseTracker = component;   // exposed for tests
})();