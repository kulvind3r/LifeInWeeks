(() => {
  'use strict';
  const SETTINGS_KEY = 'life-in-weeks-settings-v1';
  const DATABASE_NAME = 'life-in-weeks-images';
  const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
  const WEEKS_PER_YEAR = 52;
  const WEEK_DAYS = 7;
  const DAY_MS = 86400000;
  const DEFAULT_COLORS = { titleColor: '#f3f0e8', quoteColor: '#abb5c7', filledColor: '#78c6c0', emptyColor: '#314054', currentColor: '#ef5555', markerColor: '#d8e0e9' };
  const fields = ['birthDate', 'lifeExpectancy', 'calendarTitle', 'calendarQuote', ...Object.keys(DEFAULT_COLORS)];
  const ui = {};
  let wallpaper;
  let pointer;
  let calendarSize = 'full';

  function loadState() {
    try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch { return {}; }
  }

  function overlayState() {
    return { left: ui.overlay.style.left || '8%', top: ui.overlay.style.top || '8%', width: ui.overlay.style.width || '62%' };
  }

  function saveState() {
    const state = { overlay: overlayState(), wallpaperOrientation: wallpaper?.orientation || loadState().wallpaperOrientation, calendarSize };
    fields.forEach((name) => { state[name] = ui[name].value; });
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(state)); } catch { toast('Browser storage is full. Settings were not saved.'); }
  }

  function restoreState() {
    const state = loadState();
    fields.forEach((name) => { ui[name].value = state[name] || DEFAULT_COLORS[name] || (name === 'lifeExpectancy' ? '90' : name === 'calendarTitle' ? 'My life in weeks' : ''); });
    calendarSize = state.calendarSize === 'small' ? 'small' : 'full';
    updateCalendarSizeButtons();
    Object.assign(ui.overlay.style, state.overlay || {});
  }

  function calendarStyle() {
    return calendarSize === 'small' ? 'small' : 'full';
  }

  function updateCalendarSizeButtons() {
    [['full', ui.calendarSizeFull], ['small', ui.calendarSizeSmall]].forEach(([size, button]) => {
      const isActive = calendarSize === size;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });
  }

  function settings() {
    const birthDate = new Date(`${ui.birthDate.value}T00:00:00`);
    const expectancy = Number(ui.lifeExpectancy.value);
    if (!ui.birthDate.value || Number.isNaN(birthDate.getTime()) || birthDate > new Date() || !Number.isInteger(expectancy) || expectancy < 1 || expectancy > 125) return null;
    return {
      birthDate,
      expectancy,
      title: ui.calendarTitle.value.trim() || 'My life in weeks',
      quote: ui.calendarQuote.value.trim(),
      colors: Object.fromEntries(Object.keys(DEFAULT_COLORS).map((name) => [name, ui[name].value]))
    };
  }

  function metrics(config) {
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    let ageYears = now.getFullYear() - config.birthDate.getFullYear();
    let anniversary = new Date(config.birthDate.getFullYear() + ageYears, config.birthDate.getMonth(), config.birthDate.getDate());
    if (anniversary > now) {
      ageYears -= 1;
      anniversary = new Date(config.birthDate.getFullYear() + ageYears, config.birthDate.getMonth(), config.birthDate.getDate());
    }
    const weekInAgeYear = Math.min(WEEKS_PER_YEAR - 1, Math.max(0, Math.floor((now - anniversary) / DAY_MS / WEEK_DAYS)));
    const completedWeeks = ageYears * WEEKS_PER_YEAR + weekInAgeYear;
    const totalWeeks = config.expectancy * WEEKS_PER_YEAR;
    return { completedWeeks, currentWeek: completedWeeks, totalWeeks, lifeLeftPercent: Math.max(0, (1 - completedWeeks / totalWeeks) * 100) };
  }

  function buildCalendar(target, config) {
    const data = metrics(config);
    target.replaceChildren();
    const title = document.createElement('h3');
    title.className = 'calendar-title';
    title.textContent = config.title;
    target.append(title);
    if (config.quote) {
      const quote = document.createElement('p');
      quote.className = 'calendar-quote';
      quote.textContent = `“${config.quote}”`;
      target.append(quote);
    }
    const grid = document.createElement('div');
    grid.className = 'weeks';
    grid.append(document.createElement('span'));
    for (let week = 1; week <= WEEKS_PER_YEAR; week += 1) {
      const label = document.createElement('span');
      label.className = 'week-label';
      label.textContent = week % 4 === 0 ? week : '';
      grid.append(label);
    }
    for (let year = 0; year < config.expectancy; year += 1) {
      const label = document.createElement('span');
      label.className = 'year-label';
      label.textContent = year;
      grid.append(label);
      for (let week = 0; week < WEEKS_PER_YEAR; week += 1) {
        const index = year * WEEKS_PER_YEAR + week;
        const box = document.createElement('span');
        box.className = `week${week % 4 === 3 ? ' guide' : ''}${index < data.completedWeeks ? ' done' : ''}${index === data.currentWeek && index < data.totalWeeks ? ' current' : ''}`;
        grid.append(box);
      }
    }
    target.append(grid);
    const footer = document.createElement('p');
    footer.className = 'calendar-footer';
    footer.textContent = `${data.lifeLeftPercent.toFixed(1)}% left`;
    target.append(footer);
    return data;
  }

  function render() {
    const config = settings();
    if (!config) {
      ui.card.replaceChildren();
      ui.overlayCalendar.width = 0;
      ui.overlayCalendar.height = 0;
      return;
    }
    ui.app.style.setProperty('--title-color', config.colors.titleColor);
    ui.app.style.setProperty('--quote-color', config.colors.quoteColor);
    ui.app.style.setProperty('--filled-color', config.colors.filledColor);
    ui.app.style.setProperty('--empty-color', config.colors.emptyColor);
    ui.app.style.setProperty('--current-color', config.colors.currentColor);
    ui.app.style.setProperty('--marker-color', config.colors.markerColor);
    buildCalendar(ui.card, config);
    renderWallpaperPreview(config);
    saveState();
    window.requestAnimationFrame(constrainOverlay);
  }

  function renderWallpaperPreview(config) {
    const previewWidth = 1000;
    const draft = document.createElement('canvas');
    const draftContext = draft.getContext('2d');
    const box = { x: 0, y: 0, width: previewWidth, background: 'rgba(0,0,0,.55)', cornerRadius: previewWidth * .045, topPaddingRatio: .03 };
    const previewHeight = Math.ceil(drawWallpaperCalendar(draftContext, config, box));
    ui.overlayCalendar.width = previewWidth;
    ui.overlayCalendar.height = previewHeight;
    drawWallpaperCalendar(ui.overlayCalendar.getContext('2d'), config, box);
  }

  function drawWallpaperCalendar(context, config, box) {
    return calendarStyle() === 'small' ? drawSmallCalendar(context, config, box) : drawCalendar(context, config, box);
  }

  function imageDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore('wallpapers');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  async function saveWallpaper(orientation, blob) {
    const database = await imageDatabase();
    await new Promise((resolve, reject) => {
      const transaction = database.transaction('wallpapers', 'readwrite');
      transaction.objectStore('wallpapers').put(blob, orientation);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
    });
    database.close();
  }

  async function getWallpaper(orientation) {
    const database = await imageDatabase();
    const blob = await new Promise((resolve, reject) => {
      const request = database.transaction('wallpapers').objectStore('wallpapers').get(orientation);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    database.close();
    return blob;
  }

  function readImage(blob) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const source = URL.createObjectURL(blob);
      image.onload = () => { URL.revokeObjectURL(source); resolve(image); };
      image.onerror = () => { URL.revokeObjectURL(source); reject(new Error('Image read failed')); };
      image.src = source;
    });
  }

  async function setWallpaper(blob, persist) {
    const image = await readImage(blob);
    const orientation = image.naturalWidth >= image.naturalHeight ? 'landscape' : 'portrait';
    wallpaper = { image, orientation, type: blob.type || 'image/jpeg' };
    ui.wallpaperPreview.src = URL.createObjectURL(blob);
    ui.wallpaperPreview.onload = () => window.requestAnimationFrame(() => {
      syncWallpaperCanvas();
      if (persist) sizeGridForWallpaper();
      constrainOverlay();
    });
    ui.stage.classList.remove('hidden');
    ui.downloadWallpaper.disabled = false;
    ui.resetCalendar.disabled = false;
    ui.wallpaperStatus.textContent = `${orientation[0].toUpperCase()}${orientation.slice(1)} image ready. It is saved in this browser.`;
    if (persist) await saveWallpaper(orientation, blob);
    saveState();
  }

  async function uploadWallpaper(event) {
    const [file] = event.target.files;
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      toast('Use a JPG, PNG, or WebP image smaller than 30 MB.');
      event.target.value = '';
      return;
    }
    try { await setWallpaper(file, true); } catch { toast('This image could not be opened.'); }
  }

  function drawCalendar(context, config, box) {
    const color = config.colors;
    const data = metrics(config);
    const startYear = box.startYear || 0;
    const endYear = Math.min(box.endYear || config.expectancy, config.expectancy);
    const displayedYears = endYear - startYear;
    const padding = box.width * (box.paddingRatio || .065);
    const topPadding = box.width * (box.topPaddingRatio ?? box.paddingRatio ?? .065);
    const titleSize = box.width * (box.titleRatio || .045);
    const labelSize = Math.max(8, box.width * .011);
    const quoteSpace = box.quoteSpace || 2.85;
    const gridTop = box.y + topPadding + titleSize * (config.quote ? quoteSpace : 1.75);
    const gridLeft = box.x + padding + box.width * (box.labelRatio || .055);
    const gridWidth = box.width - padding * 2 - box.width * (box.labelRatio || .055);
    const baseGap = Math.max(1, box.width * (box.gapRatio || .003));
    const rowGap = baseGap + (box.isPrint ? 2 : 0);
    const columnGap = baseGap + (box.isPrint ? 1 : 0);
    const markerGap = box.isPrint ? 2 : 0;
    const markerGapCount = WEEKS_PER_YEAR / 4 - 1;
    const cell = (gridWidth - columnGap * 51 - markerGap * markerGapCount) / WEEKS_PER_YEAR;
    const gridHeight = cell * displayedYears + rowGap * (displayedYears - 1);
    const columnX = (week) => gridLeft + week * (cell + columnGap) + Math.floor(week / 4) * markerGap;
    const calendarHeight = gridTop + gridHeight + padding - box.y;
    context.fillStyle = box.background || 'rgba(6,12,23,.84)';
    if (box.cornerRadius) {
      const radius = Math.min(box.cornerRadius, box.width / 2, calendarHeight / 2);
      context.beginPath();
      context.roundRect(box.x, box.y, box.width, calendarHeight, radius);
      context.fill();
    } else {
      context.fillRect(box.x, box.y, box.width, calendarHeight);
    }
    context.fillStyle = color.titleColor;
    context.font = `700 ${titleSize}px Roboto, Arial, sans-serif`;
    context.textAlign = 'center';
    context.fillText(config.title, box.x + box.width / 2, box.y + topPadding + titleSize);
    if (config.quote) {
      context.fillStyle = color.quoteColor;
      context.font = `${Math.max(11, titleSize * .42)}px Roboto, Arial, sans-serif`;
      context.fillText(`“${config.quote}”`, box.x + box.width / 2, box.y + topPadding + titleSize * 1.75, box.width - padding * 2);
    }
    context.font = `${labelSize}px monospace`;
    context.fillStyle = box.isPrint ? '#000000' : color.markerColor;
    context.textAlign = 'left';
    for (let week = 1; week <= WEEKS_PER_YEAR; week += 1) if (week % 4 === 0) context.fillText(String(week), columnX(week - 1), gridTop - labelSize * .5);
    for (let year = startYear; year < endYear; year += 1) {
      const row = year - startYear;
      context.fillStyle = box.isPrint ? '#000000' : color.markerColor;
      context.fillText(String(year), box.x + padding, gridTop + row * (cell + rowGap) + cell);
      for (let week = 0; week < WEEKS_PER_YEAR; week += 1) {
        const index = year * WEEKS_PER_YEAR + week;
        const isFilled = index < data.completedWeeks;
        context.fillStyle = box.isPrint ? (isFilled ? '#000000' : '#ffffff') : index === data.currentWeek ? color.currentColor : isFilled ? color.filledColor : color.emptyColor;
        context.fillRect(columnX(week), gridTop + row * (cell + rowGap), cell, cell);
        if (box.isPrint && !isFilled) {
          context.strokeStyle = '#000000';
          context.lineWidth = Math.max(.75, cell * .07);
          context.strokeRect(columnX(week), gridTop + row * (cell + rowGap), cell, cell);
        }
      }
    }
    context.globalAlpha = .55;
    context.strokeStyle = box.isPrint ? '#000000' : color.markerColor;
    context.lineWidth = Math.max(1, cell * .12);
    for (let week = 4; week <= WEEKS_PER_YEAR; week += 4) {
      const x = columnX(week - 1) + cell + (columnGap + markerGap) / 2;
      context.beginPath();
      context.moveTo(x, gridTop);
      context.lineTo(x, gridTop + gridHeight);
      context.stroke();
    }
    context.globalAlpha = 1;
    if (box.isPrint) return calendarHeight;
    context.fillStyle = box.isPrint ? '#000000' : color.markerColor;
    context.font = `${Math.max(11, labelSize * 1.25)}px monospace`;
    context.textAlign = 'center';
    context.fillText(`${data.lifeLeftPercent.toFixed(1)}% left`, box.x + box.width / 2, gridTop + gridHeight + padding * .55);
    return calendarHeight;
  }

  function drawSmallCalendar(context, config, box) {
    const color = config.colors;
    const data = metrics(config);
    const width = box.width;
    const centerX = box.x + width / 2;
    const padding = width * (box.paddingRatio ?? .05);
    const topPadding = width * (box.topPaddingRatio ?? .03);
    const bottomPadding = width * .045;
    const titleSize = width * (box.titleRatio || .052);
    const statSize = width * (box.statRatio || .032);
    const quoteSize = Math.max(8, titleSize * .42);
    const weekLabelSize = Math.max(8, width * .013);
    const yearLabelSize = Math.max(8, width * .013);
    const totalYears = config.expectancy;
    const completedYears = Math.min(totalYears, Math.floor(data.completedWeeks / WEEKS_PER_YEAR));
    const currentYear = Math.min(totalYears - 1, Math.floor(data.currentWeek / WEEKS_PER_YEAR));
    const rowCount = Math.min(5, totalYears);
    let startYear = Math.max(0, currentYear - 2);
    startYear = Math.max(0, Math.min(startYear, totalYears - rowCount));
    const displayedYears = [];
    for (let i = 0; i < rowCount; i += 1) displayedYears.push(startYear + i);
    const yearGutter = width * .045;
    const gridLeft = box.x + padding + yearGutter;
    const gridWidth = width - padding * 2 - yearGutter;
    const columnCount = 26;
    const columnGap = Math.max(1, width * .0022);
    const rowGap = Math.max(1, width * .0022);
    const cellWidth = (gridWidth - columnGap * (columnCount - 1)) / columnCount;
    const cellHeight = cellWidth * .92;
    const gridHeight = rowCount * cellHeight + (rowCount - 1) * rowGap;
    const titleTop = box.y + topPadding;
    const textGap = titleSize * .7;
    let cursorTop = titleTop + titleSize + textGap;
    const quoteTop = cursorTop;
    if (config.quote) cursorTop += quoteSize + textGap;
    const statsTop = cursorTop;
    const markerGap = width * .016;
    const weekLabelTop = statsTop + statSize + markerGap;
    const gridTop = weekLabelTop + weekLabelSize + markerGap;
    const footerTop = gridTop + gridHeight + width * .045;
    const calendarHeight = footerTop + statSize + bottomPadding - box.y;

    context.fillStyle = box.background || 'rgba(6,12,23,.84)';
    if (box.cornerRadius) {
      const radius = Math.min(box.cornerRadius, width / 2, calendarHeight / 2);
      context.beginPath();
      context.roundRect(box.x, box.y, width, calendarHeight, radius);
      context.fill();
    } else {
      context.fillRect(box.x, box.y, width, calendarHeight);
    }

    context.textBaseline = 'top';
    context.textAlign = 'center';
    context.fillStyle = color.titleColor;
    context.font = `700 ${titleSize}px Roboto, Arial, sans-serif`;
    context.fillText(config.title, centerX, titleTop);
    if (config.quote) {
      context.fillStyle = color.quoteColor;
      context.font = `${quoteSize}px Roboto, Arial, sans-serif`;
      context.fillText(`“${config.quote}”`, centerX, quoteTop, width - padding * 2);
    }

    const finishedPercent = data.totalWeeks ? Math.min(100, Math.max(0, data.completedWeeks / data.totalWeeks * 100)) : 0;
    const passedYearsLabel = completedYears > 0 ? `0-${completedYears - 1} yrs` : '0 yrs';
    const remainingYears = Math.max(0, totalYears - completedYears);
    const remainingYearsLabel = remainingYears > 0 ? `${completedYears + 1}-${totalYears} yrs` : '0 yrs';
    const drawStatLine = (leftText, rightText, top) => {
      context.font = `500 ${statSize}px Roboto, Arial, sans-serif`;
      context.fillStyle = color.titleColor;
      context.textAlign = 'left';
      const gap = statSize * .9;
      const leftWidth = context.measureText(leftText).width;
      const rightWidth = context.measureText(rightText).width;
      const startX = centerX - (leftWidth + gap + rightWidth) / 2;
      context.fillText(leftText, startX, top);
      context.fillText(rightText, startX + leftWidth + gap, top);
    };

    drawStatLine(passedYearsLabel, `${finishedPercent.toFixed(1)}% Finished`, statsTop);

    context.fillStyle = color.markerColor;
    context.font = `${weekLabelSize}px monospace`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (let week = 8; week <= 48; week += 8) {
      const column = Math.floor((week - 1) / 2);
      const x = gridLeft + column * (cellWidth + columnGap) + cellWidth / 2;
      context.fillText(String(week), x, weekLabelTop + weekLabelSize / 2);
    }

    context.font = `${yearLabelSize}px monospace`;
    context.textAlign = 'right';
    context.textBaseline = 'middle';
    displayedYears.forEach((year, row) => {
      const y = gridTop + row * (cellHeight + rowGap) + cellHeight / 2;
      context.fillText(String(year), gridLeft - width * .008, y);
    });

    displayedYears.forEach((year, row) => {
      const y = gridTop + row * (cellHeight + rowGap);
      for (let column = 0; column < columnCount; column += 1) {
        const startIndex = year * WEEKS_PER_YEAR + column * 2;
        const endIndex = startIndex + 1;
        const isCurrent = data.currentWeek < data.totalWeeks && data.currentWeek >= startIndex && data.currentWeek <= endIndex;
        context.fillStyle = isCurrent ? color.currentColor : endIndex < data.completedWeeks ? color.filledColor : color.emptyColor;
        context.fillRect(gridLeft + column * (cellWidth + columnGap), y, cellWidth, cellHeight);
      }
    });

    context.globalAlpha = .55;
    context.strokeStyle = color.markerColor;
    context.lineWidth = Math.max(1, cellWidth * .06);
    for (let week = 8; week <= 48; week += 8) {
      const column = Math.floor((week - 1) / 2);
      const x = gridLeft + column * (cellWidth + columnGap) + cellWidth + columnGap / 2;
      context.beginPath();
      context.moveTo(x, gridTop);
      context.lineTo(x, gridTop + gridHeight);
      context.stroke();
    }
    context.globalAlpha = 1;

    context.textBaseline = 'top';
    context.textAlign = 'center';
    drawStatLine(remainingYearsLabel, `${data.lifeLeftPercent.toFixed(1)}% Left`, footerTop);

    context.textBaseline = 'alphabetic';
    return calendarHeight;
  }

  function readablePrintColor(color, fallback) {
    const red = Number.parseInt(color.slice(1, 3), 16);
    const green = Number.parseInt(color.slice(3, 5), 16);
    const blue = Number.parseInt(color.slice(5, 7), 16);
    const luminance = (red * 299 + green * 587 + blue * 114) / 1000;
    return luminance > 175 ? fallback : color;
  }

  function printConfig(config) {
    return {
      ...config,
      colors: {
        ...config.colors,
        titleColor: readablePrintColor(config.colors.titleColor, '#18212b'),
        quoteColor: readablePrintColor(config.colors.quoteColor, '#4b5563'),
        markerColor: readablePrintColor(config.colors.markerColor, '#4b5563')
      }
    };
  }

  function printBox({ width, height, offset, range }) {
    return {
      x: offset + width * .055,
      y: height * .012,
      width: width * .89,
      background: '#ffffff',
      isPrint: true,
      paddingRatio: .025,
      labelRatio: .03,
      quoteSpace: 2.5,
      startYear: range?.startYear,
      endYear: range?.endYear
    };
  }

  function createPrintCanvas({ width, height, copies, firstRange, secondRange }) {
    const calendarConfig = settings();
    if (!calendarConfig) return null;
    const config = printConfig(calendarConfig);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    if (copies === 1) drawCalendar(context, config, printBox({ width, height, offset: 0, range: firstRange }));
    else {
      const half = width / 2;
      drawCalendar(context, config, printBox({ width: half, height, offset: 0, range: firstRange }));
      drawCalendar(context, config, printBox({ width: half, height, offset: half, range: secondRange }));
      context.strokeStyle = '#9ca3af';
      context.setLineDash([12, 10]);
      context.beginPath();
      context.moveTo(half, 0);
      context.lineTo(half, height);
      context.stroke();
    }
    return canvas;
  }

  function downloadPdf(a4) {
    const calendarConfig = settings();
    if (!calendarConfig) return toast('Add a valid date of birth first.');
    if (!window.jspdf) return toast('PDF tools did not load. Check your connection and try again.');
    const orientation = a4 ? 'portrait' : 'landscape';
    const pdf = new window.jspdf.jsPDF({ orientation, unit: 'mm', format: 'a4' });
    if (a4) {
      for (let startYear = 0; startYear < calendarConfig.expectancy; startYear += 75) {
        if (startYear > 0) pdf.addPage('a4', orientation);
        const canvas = createPrintCanvas({
          width: 1240,
          height: 1754,
          copies: 1,
          firstRange: { startYear, endYear: Math.min(startYear + 75, calendarConfig.expectancy) }
        });
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 210, 297);
      }
    } else {
      const shouldSplitA5 = calendarConfig.expectancy > 75;
      const canvas = createPrintCanvas({
        width: 1754,
        height: 1240,
        copies: 2,
        firstRange: shouldSplitA5 ? { startYear: 0, endYear: 75 } : undefined,
        secondRange: shouldSplitA5 ? { startYear: 75, endYear: calendarConfig.expectancy } : undefined
      });
      pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 297, 210);
    }
    pdf.save(a4 ? 'life-in-weeks-a4.pdf' : 'life-in-weeks-two-a5.pdf');
  }

  function downloadWallpaper() {
    const config = settings();
    if (!wallpaper || !config) return toast('Add a wallpaper and a valid date of birth first.');
    const canvas = document.createElement('canvas');
    canvas.width = wallpaper.image.naturalWidth;
    canvas.height = wallpaper.image.naturalHeight;
    const context = canvas.getContext('2d');
    context.drawImage(wallpaper.image, 0, 0);
    const imageRect = ui.wallpaperPreview.getBoundingClientRect();
    const calendarRect = ui.overlay.getBoundingClientRect();
    const scale = canvas.width / imageRect.width;
    drawWallpaperCalendar(context, config, {
      x: (calendarRect.left - imageRect.left) * scale,
      y: (calendarRect.top - imageRect.top) * scale,
      width: calendarRect.width * scale,
      background: 'rgba(0,0,0,.55)',
      cornerRadius: calendarRect.width * scale * .045,
      topPaddingRatio: .03
    });
    const type = ['image/jpeg', 'image/png', 'image/webp'].includes(wallpaper.type) ? wallpaper.type : 'image/jpeg';
    canvas.toBlob((blob) => {
      if (!blob) return toast('The wallpaper image could not be created.');
      const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
      const source = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.download = `life-in-weeks-wallpaper.${extension}`;
      link.href = source;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(source), 1000);
    }, type, .92);
  }

  function constrainOverlay() {
    if (!wallpaper || ui.stage.classList.contains('hidden')) return;
    const canvas = ui.canvas.getBoundingClientRect();
    const overlay = ui.overlay.getBoundingClientRect();
    if (!canvas.width || !canvas.height || !overlay.width || !overlay.height) return;
    const aspectRatio = overlay.height / overlay.width;
    const maxWidth = Math.min(canvas.width * .92, canvas.height * .9 / aspectRatio);
    const width = Math.min(overlay.width, maxWidth);
    const left = Math.max(0, Math.min(canvas.width - width, overlay.left - canvas.left));
    const height = width * aspectRatio;
    const top = Math.max(0, Math.min(canvas.height - height, overlay.top - canvas.top));
    ui.overlay.style.width = `${width / canvas.width * 100}%`;
    ui.overlay.style.left = `${left / canvas.width * 100}%`;
    ui.overlay.style.top = `${top / canvas.height * 100}%`;
  }

  function syncWallpaperCanvas() {
    const imageWidth = ui.wallpaperPreview.getBoundingClientRect().width;
    if (imageWidth) ui.canvas.style.width = `${imageWidth}px`;
  }

  function sizeGridForWallpaper() {
    ui.overlay.style.aspectRatio = 'auto';
    const canvas = ui.canvas.getBoundingClientRect();
    const overlay = ui.overlay.getBoundingClientRect();
    if (!canvas.width || !canvas.height || !overlay.width || !overlay.height) return;
    const aspectRatio = overlay.height / overlay.width;
    const isPortrait = wallpaper.orientation === 'portrait';
    const widthTarget = canvas.width * (isPortrait ? .68 : .42);
    const heightLimit = canvas.height * (isPortrait ? .72 : .68);
    const width = Math.min(widthTarget, heightLimit / aspectRatio);
    const height = width * aspectRatio;
    ui.overlay.style.width = `${width / canvas.width * 100}%`;
    ui.overlay.style.left = `${(canvas.width - width) / canvas.width * 50}%`;
    ui.overlay.style.top = `${(canvas.height - height) / canvas.height * 50}%`;
  }

  function startDrag(event) {
    if (!wallpaper) return;
    const rectangle = ui.overlay.getBoundingClientRect();
    pointer = { x: event.clientX, y: event.clientY, left: rectangle.left, top: rectangle.top };
    ui.stage.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function moveDrag(event) {
    if (!pointer) return;
    const canvas = ui.canvas.getBoundingClientRect();
    const width = ui.overlay.getBoundingClientRect().width;
    const height = ui.overlay.getBoundingClientRect().height;
    const left = Math.max(0, Math.min(canvas.width - width, pointer.left - canvas.left + event.clientX - pointer.x));
    const top = Math.max(0, Math.min(canvas.height - height, pointer.top - canvas.top + event.clientY - pointer.y));
    ui.overlay.style.left = `${left / canvas.width * 100}%`;
    ui.overlay.style.top = `${top / canvas.height * 100}%`;
  }

  function nudgeOverlay(deltaX, deltaY) {
    if (!wallpaper || ui.stage.classList.contains('hidden')) return;
    const canvas = ui.canvas.getBoundingClientRect();
    const overlay = ui.overlay.getBoundingClientRect();
    if (!canvas.width || !canvas.height || !overlay.width || !overlay.height) return;
    const left = Math.max(0, Math.min(canvas.width - overlay.width, overlay.left - canvas.left + deltaX));
    const top = Math.max(0, Math.min(canvas.height - overlay.height, overlay.top - canvas.top + deltaY));
    ui.overlay.style.left = `${left / canvas.width * 100}%`;
    ui.overlay.style.top = `${top / canvas.height * 100}%`;
    saveState();
  }

  function centerOverlay() {
    if (!wallpaper || ui.stage.classList.contains('hidden')) return;
    const canvas = ui.canvas.getBoundingClientRect();
    const overlay = ui.overlay.getBoundingClientRect();
    if (!canvas.width || !canvas.height || !overlay.width || !overlay.height) return;
    ui.overlay.style.left = `${(canvas.width - overlay.width) / canvas.width * 50}%`;
    ui.overlay.style.top = `${(canvas.height - overlay.height) / canvas.height * 50}%`;
    saveState();
  }

  function handleOverlayKeydown(event) {
    if (!wallpaper || ui.wallpaperPanel.hidden) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return;
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 2;
    nudgeOverlay(direction[0] * step, direction[1] * step);
  }

  function updateCalendarSize(size) {
    if (calendarSize === size) return;
    const hasWallpaper = wallpaper && !ui.stage.classList.contains('hidden');
    let centerX = 0;
    let centerY = 0;
    if (hasWallpaper) {
      const canvas = ui.canvas.getBoundingClientRect();
      const overlay = ui.overlay.getBoundingClientRect();
      centerX = overlay.left + overlay.width / 2 - canvas.left;
      centerY = overlay.top + overlay.height / 2 - canvas.top;
    }
    calendarSize = size === 'small' ? 'small' : 'full';
    updateCalendarSizeButtons();
    render();
    if (!hasWallpaper) return;
    window.requestAnimationFrame(() => {
      const canvas = ui.canvas.getBoundingClientRect();
      const overlay = ui.overlay.getBoundingClientRect();
      if (!canvas.width || !canvas.height || !overlay.width || !overlay.height) return;
      const left = Math.max(0, Math.min(canvas.width - overlay.width, centerX - overlay.width / 2));
      const top = Math.max(0, Math.min(canvas.height - overlay.height, centerY - overlay.height / 2));
      ui.overlay.style.left = `${left / canvas.width * 100}%`;
      ui.overlay.style.top = `${top / canvas.height * 100}%`;
      saveState();
    });
  }

  function stopDrag() { if (pointer) { pointer = null; saveState(); } }

  function selectTab(event) {
    const isWallpaperTab = event.currentTarget === ui.wallpaperTab;
    ui.gridTab.classList.toggle('is-active', !isWallpaperTab);
    ui.wallpaperTab.classList.toggle('is-active', isWallpaperTab);
    ui.gridTab.setAttribute('aria-selected', String(!isWallpaperTab));
    ui.wallpaperTab.setAttribute('aria-selected', String(isWallpaperTab));
    ui.gridPanel.hidden = isWallpaperTab;
    ui.wallpaperPanel.hidden = !isWallpaperTab;
    if (isWallpaperTab) window.requestAnimationFrame(() => {
      syncWallpaperCanvas();
      constrainOverlay();
    });
  }

  function toast(message) {
    ui.toast.textContent = message;
    ui.toast.classList.add('show');
    window.setTimeout(() => ui.toast.classList.remove('show'), 3200);
  }

  async function restoreWallpaper() {
    try {
      const orientation = loadState().wallpaperOrientation || 'landscape';
      const blob = await getWallpaper(orientation) || await getWallpaper(orientation === 'landscape' ? 'portrait' : 'landscape');
      if (blob) await setWallpaper(blob, false);
    } catch { /* Browser storage can reject large images. */ }
  }

  document.addEventListener('DOMContentLoaded', () => {
    Object.assign(ui, {
      app: document.getElementById('lifeApp'), card: document.getElementById('calendarCard'), overlayCalendar: document.getElementById('overlayCalendar'),
      stage: document.getElementById('wallpaperStage'), canvas: document.getElementById('wallpaperCanvas'),
      wallpaperPreview: document.getElementById('wallpaperPreview'), overlay: document.getElementById('calendarOverlay'), wallpaperStatus: document.getElementById('wallpaperStatus'),
      downloadWallpaper: document.getElementById('downloadWallpaper'), resetCalendar: document.getElementById('resetCalendar'), calendarSizeFull: document.getElementById('calendarSizeFull'), calendarSizeSmall: document.getElementById('calendarSizeSmall'), toast: document.getElementById('toast'), gridTab: document.getElementById('gridTab'),
      wallpaperTab: document.getElementById('wallpaperTab'), gridPanel: document.getElementById('gridPanel'), wallpaperPanel: document.getElementById('wallpaperPanel')
    });
    fields.forEach((name) => { ui[name] = document.getElementById(name); });
    restoreState();
    render();
    fields.forEach((name) => ui[name].addEventListener('input', render));
    document.getElementById('wallpaperInput').addEventListener('change', uploadWallpaper);
    document.getElementById('downloadA4').addEventListener('click', () => downloadPdf(true));
    document.getElementById('downloadA5').addEventListener('click', () => downloadPdf(false));
    ui.downloadWallpaper.addEventListener('click', downloadWallpaper);
    ui.resetCalendar.addEventListener('click', centerOverlay);
    ui.calendarSizeFull.addEventListener('click', () => updateCalendarSize('full'));
    ui.calendarSizeSmall.addEventListener('click', () => updateCalendarSize('small'));
    document.addEventListener('keydown', handleOverlayKeydown);
    ui.gridTab.addEventListener('click', selectTab);
    ui.wallpaperTab.addEventListener('click', selectTab);
    ui.stage.addEventListener('pointerdown', startDrag);
    ui.stage.addEventListener('pointermove', moveDrag);
    ui.stage.addEventListener('pointerup', stopDrag);
    ui.stage.addEventListener('pointercancel', stopDrag);
    restoreWallpaper();
  });
})();
