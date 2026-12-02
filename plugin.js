class Plugin extends AppPlugin {
    onLoad() {
        this.STORAGE_KEY = 'thymer-indent-rainbow';
        this.PANEL_TYPE = 'thymer-ir-settings';
        // Thymer tags every guide with data-indent-level (1-based). Generate enough
        // rules to cover any realistic nesting depth.
        this.MAX_LEVELS = 64;

        this.PALETTES = {
            theme: [
                'var(--color-primary-500, #8b5cf6)',
                'var(--color-primary-400, #a78bfa)',
                'var(--color-primary-300, #c4b5fd)',
                'var(--color-primary-600, #7c3aed)',
                'var(--color-primary-200, #ddd6fe)'
            ],
            rainbow: ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6'],
            ocean: ['#0077b6', '#00b4d8', '#48cae4', '#90e0ef', '#ade8f4', '#023e8a', '#0096c7'],
            sunset: ['#ff6b6b', '#ff8e53', '#feca57', '#ff9ff3', '#ee5a24', '#ff4757'],
            forest: ['#2d6a4f', '#40916c', '#52b788', '#74c69d', '#95d5b2', '#b7e4c7', '#1b4332'],
            monochrome: ['#6b7280', '#9ca3af', '#d1d5db', '#4b5563', '#374151', '#e5e7eb', '#1f2937', '#f3f4f6']
        };

        this.PALETTE_LABELS = {
            theme: 'Theme', rainbow: 'Rainbow', ocean: 'Ocean',
            sunset: 'Sunset', forest: 'Forest', monochrome: 'Monochrome'
        };

        this.DEFAULTS = { palette: 'rainbow', enabled: true, width: 1, opacity: 0.45 };

        this.settings = this._loadSettings();

        // A single stylesheet we own: ui.injectCSS() appends a new <style> on every
        // call, so it can't be used for palette changes.
        document.getElementById('thymer-ir-styles')?.remove();
        this._styleEl = document.createElement('style');
        this._styleEl.id = 'thymer-ir-styles';
        document.head.appendChild(this._styleEl);

        this._renderStyles();

        try {
            this._wireUI();
        } catch (e) {
            // Never let an SDK change take the coloring down with it.
            console.warn('[indent-rainbow] UI setup failed; guides still work.', e);
        }

        // After _wireUI so the status bar tooltip can be set.
        this._applySettings();

        this._warnTimer = setTimeout(() => {
            this._warnTimer = 0;
            const lines = document.querySelectorAll('.listitem-indentline');
            if (lines.length && !document.querySelector('.listitem-indentline[data-indent-level]')) {
                console.warn('[indent-rainbow] Thymer indent lines have no data-indent-level; falling back to native guides.');
            }
        }, 2000);
    }

    _formatLabel(name) {
        return this.PALETTE_LABELS[name] || String(name).split(/[-_\s]+/).filter(Boolean)
            .map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
    }

    _clamp(value, min, max, fallback) {
        if (value === '' || value === null || value === undefined) return fallback;
        const n = Number(value);
        if (!isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    }

    _loadSettings() {
        let stored = {};
        try {
            stored = JSON.parse(localStorage.getItem(this.STORAGE_KEY) || '{}');
        } catch (e) {}
        if (!stored || typeof stored !== 'object') stored = {};

        const s = { ...this.DEFAULTS, ...stored };

        // One-time migration from the 1.x per-key storage format.
        if (stored.palette === undefined) {
            const legacy = localStorage.getItem('indent-rainbow-scheme');
            if (legacy) s.palette = legacy;
        }
        if (stored.width === undefined) {
            const legacy = parseFloat(localStorage.getItem('indent-rainbow-width'));
            if (isFinite(legacy)) s.width = legacy;
        }
        if (stored.opacity === undefined) {
            const legacy = parseFloat(localStorage.getItem('indent-rainbow-opacity'));
            if (isFinite(legacy)) s.opacity = legacy;
        }
        if (stored.enabled === undefined) {
            const legacy = localStorage.getItem('indent-rainbow-enabled');
            if (legacy !== null) s.enabled = legacy !== 'false';
        }

        if (!this.PALETTES[s.palette]) s.palette = this.DEFAULTS.palette;
        s.width = this._clamp(s.width, 0.5, 3, this.DEFAULTS.width);
        s.opacity = this._clamp(s.opacity, 0, 1, this.DEFAULTS.opacity);
        s.enabled = s.enabled !== false;
        return s;
    }

    _scheduleSave() {
        clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => this._saveSettings(), 250);
    }

    _saveSettings() {
        this._saveTimer = 0;
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(this.settings));
        } catch (e) {}
    }

    _updateSettings(next) {
        const paletteChanged = next.palette !== undefined && next.palette !== this.settings.palette;
        this.settings = { ...this.settings, ...next };
        this._applySettings();
        if (paletteChanged) this._renderStyles();
        this._scheduleSave();
    }

    _applySettings() {
        document.documentElement.style.setProperty('--thymer-ir-width', `${this.settings.width}px`);
        document.documentElement.style.setProperty('--thymer-ir-opacity', String(this.settings.opacity));
        document.body.classList.toggle('thymer-ir-active', this.settings.enabled);
        if (this._statusBarItem?.setTooltip) {
            const state = this.settings.enabled ? '' : ' (off)';
            this._statusBarItem.setTooltip(`Indent Rainbow: ${this._formatLabel(this.settings.palette)}${state} - Click for settings`);
        }
    }

    _renderStyles() {
        const palette = this.PALETTES[this.settings.palette] || this.PALETTES[this.DEFAULTS.palette];

        let levels = '';
        for (let level = 1; level <= this.MAX_LEVELS; level++) {
            levels += `body.thymer-ir-active .listitem-indentline[data-indent-level="${level}"]{--thymer-ir-color:${palette[(level - 1) % palette.length]}}\n`;
        }

        this._styleEl.textContent = `
:root { --thymer-ir-width: 1px; --thymer-ir-opacity: 0.45; }

/* The native guide is a 0-width box with a 0.5px dotted left border. Use the
   border for thickness so the line is exactly as wide as the setting says. */
body.thymer-ir-active .listitem-indentline {
    border-left: var(--thymer-ir-width, 1px) solid var(--thymer-ir-color, currentColor) !important;
    background: none !important;
    opacity: var(--thymer-ir-opacity, 0.45) !important;
    transition: opacity 0.15s ease !important;
}
body.thymer-ir-active .listitem:hover .listitem-indentline {
    opacity: min(calc(var(--thymer-ir-opacity, 0.45) + 0.3), 0.9) !important;
}
/* If a future build drops data-indent-level, degrade to the native guide
   instead of painting every line one flat color. */
body.thymer-ir-active .listitem-indentline:not([data-indent-level]) {
    border-left: 0.5px dotted var(--ed-indent-line-color, currentColor) !important;
    opacity: 1 !important;
}
@media (prefers-reduced-motion: reduce) {
    body.thymer-ir-active .listitem-indentline { transition: none !important; }
}
${levels}
.thymer-ir-settings { padding: 24px; max-width: 640px; margin: 0 auto; }
.thymer-ir-settings h2 { margin: 0 0 4px; font-size: 1.3em; }
.thymer-ir-settings .desc { margin: 0 0 24px; color: var(--color-text-400, inherit); font-size: 0.95em; }
.thymer-ir-settings section { margin-bottom: 24px; }
.thymer-ir-settings h3 { margin: 0 0 10px; font-size: 1em; }
.thymer-ir-toggle { display: flex; align-items: center; justify-content: space-between; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--cmdpal-border-color, rgba(128,128,128,0.18)); }
.thymer-ir-toggle input { width: 20px; height: 20px; accent-color: var(--color-primary-500, #8b5cf6); }
.thymer-ir-palettes { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.thymer-ir-palette-btn { text-align: left; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--cmdpal-border-color, rgba(128,128,128,0.18)); background: transparent; color: inherit; cursor: pointer; font: inherit; }
.thymer-ir-palette-btn[data-selected="true"] { border-color: var(--color-primary-500, #8b5cf6); background: color-mix(in srgb, var(--color-primary-500, #8b5cf6) 10%, transparent); }
.thymer-ir-swatches { display: flex; gap: 4px; margin-top: 6px; }
.thymer-ir-swatches i { display: inline-block; width: 16px; height: 16px; border-radius: 999px; box-shadow: inset 0 0 0 1px rgba(128,128,128,0.2); }
.thymer-ir-slider-row { display: flex; align-items: center; gap: 12px; }
.thymer-ir-slider-row input[type="range"] { flex: 1; accent-color: var(--color-primary-500, #8b5cf6); }
.thymer-ir-slider-val { min-width: 48px; text-align: right; font-weight: 600; font-size: 0.9em; }
.thymer-ir-reset { padding: 8px 14px; border-radius: 10px; border: 1px solid var(--cmdpal-border-color, rgba(128,128,128,0.18)); background: transparent; color: inherit; font: inherit; cursor: pointer; }
.thymer-ir-reset:hover { background: color-mix(in srgb, currentColor 6%, transparent); }
@media (max-width: 600px) { .thymer-ir-palettes { grid-template-columns: 1fr; } }
        `;
    }

    _wireUI() {
        if (!this.ui) return;

        this.ui.registerCustomPanelType(this.PANEL_TYPE, (panel) => {
            panel.setTitle('Indent Rainbow Settings');
            this._settingsPanel = panel;
            this._renderSettings(panel);
        });

        const openSettings = async () => {
            const panels = this.ui.getPanels?.() || [];
            if (this._settingsPanel && panels.includes(this._settingsPanel)) {
                this.ui.setActivePanel?.(this._settingsPanel);
                return;
            }
            try {
                const panel = await this.ui.createPanel();
                if (panel) panel.navigateToCustomType(this.PANEL_TYPE);
            } catch (e) {
                console.warn('[indent-rainbow] Could not open settings panel.', e);
            }
        };

        this._settingsCommand = this.ui.addCommandPaletteCommand({
            label: 'Plugins: Indent Rainbow',
            icon: 'paint',
            onSelected: openSettings
        });

        this._toggleCommand = this.ui.addCommandPaletteCommand({
            label: 'Plugins: Toggle Indent Rainbow',
            icon: 'paint',
            onSelected: () => this._updateSettings({ enabled: !this.settings.enabled })
        });

        this._statusBarItem = this.ui.addStatusBarItem({
            icon: 'paint',
            tooltip: 'Thymer Indent Rainbow - Click for settings',
            onClick: openSettings
        });
    }

    _renderSettings(panel) {
        const el = panel.getElement();
        if (!el) return;
        el.replaceChildren();

        const container = document.createElement('div');
        container.className = 'thymer-ir-settings';

        const header = document.createElement('header');
        const title = document.createElement('h2');
        title.textContent = 'Indent Rainbow';
        const desc = document.createElement('p');
        desc.className = 'desc';
        desc.textContent = 'Color-code your indent guides by nesting depth.';
        header.append(title, desc);
        container.appendChild(header);

        const toggleSection = document.createElement('section');
        const toggleLabel = document.createElement('label');
        toggleLabel.className = 'thymer-ir-toggle';
        const toggleText = document.createElement('span');
        toggleText.textContent = 'Enable indent rainbow';
        const toggleInput = document.createElement('input');
        toggleInput.type = 'checkbox';
        toggleInput.checked = this.settings.enabled;
        toggleInput.addEventListener('change', () => {
            this._updateSettings({ enabled: toggleInput.checked });
        });
        toggleLabel.append(toggleText, toggleInput);
        toggleSection.appendChild(toggleLabel);
        container.appendChild(toggleSection);

        const paletteSection = document.createElement('section');
        const paletteHeading = document.createElement('h3');
        paletteHeading.textContent = 'Color palette';
        paletteSection.appendChild(paletteHeading);
        const paletteGrid = document.createElement('div');
        paletteGrid.className = 'thymer-ir-palettes';
        paletteGrid.setAttribute('role', 'group');
        paletteGrid.setAttribute('aria-label', 'Color palette');

        Object.keys(this.PALETTES).forEach(key => {
            const btn = document.createElement('button');
            btn.className = 'thymer-ir-palette-btn';
            btn.type = 'button';
            btn.dataset.selected = this.settings.palette === key ? 'true' : 'false';
            btn.setAttribute('aria-pressed', this.settings.palette === key ? 'true' : 'false');
            const label = document.createElement('strong');
            label.textContent = this._formatLabel(key);
            btn.appendChild(label);
            const swatches = document.createElement('div');
            swatches.className = 'thymer-ir-swatches';
            this.PALETTES[key].forEach(color => {
                const swatch = document.createElement('i');
                swatch.style.background = color;
                swatches.appendChild(swatch);
            });
            btn.appendChild(swatches);
            btn.addEventListener('click', () => {
                paletteGrid.querySelectorAll('.thymer-ir-palette-btn').forEach(b => {
                    const selected = b === btn;
                    b.dataset.selected = selected ? 'true' : 'false';
                    b.setAttribute('aria-pressed', selected ? 'true' : 'false');
                });
                this._updateSettings({ palette: key });
            });
            paletteGrid.appendChild(btn);
        });
        paletteSection.appendChild(paletteGrid);
        container.appendChild(paletteSection);

        const widthSection = document.createElement('section');
        const widthHeading = document.createElement('h3');
        widthHeading.textContent = 'Line width';
        widthSection.appendChild(widthHeading);
        const widthRow = document.createElement('div');
        widthRow.className = 'thymer-ir-slider-row';
        const widthSlider = document.createElement('input');
        widthSlider.type = 'range';
        widthSlider.min = '0.5'; widthSlider.max = '3'; widthSlider.step = '0.5';
        widthSlider.value = String(this.settings.width);
        widthSlider.setAttribute('aria-label', 'Indent guide width');
        widthSlider.setAttribute('aria-valuetext', `${this.settings.width} pixels`);
        const widthVal = document.createElement('span');
        widthVal.className = 'thymer-ir-slider-val';
        widthVal.textContent = `${this.settings.width}px`;
        widthSlider.addEventListener('input', () => {
            const v = parseFloat(widthSlider.value);
            widthVal.textContent = `${v}px`;
            widthSlider.setAttribute('aria-valuetext', `${v} pixels`);
            this._updateSettings({ width: v });
        });
        widthRow.append(widthSlider, widthVal);
        widthSection.appendChild(widthRow);
        container.appendChild(widthSection);

        const opacitySection = document.createElement('section');
        const opacityHeading = document.createElement('h3');
        opacityHeading.textContent = 'Opacity';
        opacitySection.appendChild(opacityHeading);
        const opacityRow = document.createElement('div');
        opacityRow.className = 'thymer-ir-slider-row';
        const opacitySlider = document.createElement('input');
        opacitySlider.type = 'range';
        opacitySlider.min = '0'; opacitySlider.max = '1'; opacitySlider.step = '0.05';
        opacitySlider.value = String(this.settings.opacity);
        opacitySlider.setAttribute('aria-label', 'Indent guide opacity');
        opacitySlider.setAttribute('aria-valuetext', `${Math.round(this.settings.opacity * 100)} percent`);
        const opacityVal = document.createElement('span');
        opacityVal.className = 'thymer-ir-slider-val';
        opacityVal.textContent = `${Math.round(this.settings.opacity * 100)}%`;
        opacitySlider.addEventListener('input', () => {
            const v = parseFloat(opacitySlider.value);
            opacityVal.textContent = `${Math.round(v * 100)}%`;
            opacitySlider.setAttribute('aria-valuetext', `${Math.round(v * 100)} percent`);
            this._updateSettings({ opacity: v });
        });
        opacityRow.append(opacitySlider, opacityVal);
        opacitySection.appendChild(opacityRow);
        container.appendChild(opacitySection);

        const resetSection = document.createElement('section');
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.className = 'thymer-ir-reset';
        resetBtn.textContent = 'Reset to defaults';
        resetBtn.addEventListener('click', () => {
            this._updateSettings({ ...this.DEFAULTS });
            this._renderSettings(panel);
        });
        resetSection.appendChild(resetBtn);
        container.appendChild(resetSection);

        el.appendChild(container);
    }

    onUnload() {
        if (this._warnTimer) {
            clearTimeout(this._warnTimer);
            this._warnTimer = 0;
        }
        if (this._saveTimer) {
            clearTimeout(this._saveTimer);
            this._saveSettings();
        }
        this._styleEl?.remove();
        this._statusBarItem?.remove?.();
        this._settingsCommand?.remove?.();
        this._toggleCommand?.remove?.();
        this._settingsPanel = null;
        document.body.classList.remove('thymer-ir-active');
        document.documentElement.style.removeProperty('--thymer-ir-width');
        document.documentElement.style.removeProperty('--thymer-ir-opacity');
    }
}
