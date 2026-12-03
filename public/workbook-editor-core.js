(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MechLabWorkbook = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
    'use strict';

    function xmlAttributes(tag) {
        const attrs = {};
        const re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
        let match;
        while ((match = re.exec(tag))) attrs[match[1]] = match[2] === undefined ? match[3] : match[2];
        return attrs;
    }

    function decodeXml(value) {
        return value.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, entity) => {
            if (entity[0] === '#') {
                const hex = entity[1].toLowerCase() === 'x';
                const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
                return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
            }
            return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[entity.toLowerCase()];
        });
    }

    function escapeXml(value) {
        return String(value).replace(/[&<>"']/g, char => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
        }[char]));
    }

    function localTagName(tag) {
        const match = tag.match(/^<([\w:.-]+)/);
        return match && match[1];
    }

    function findElement(xml, tagName, attributeName, attributeValue, from = 0, to = xml.length) {
        const prefix = '(?:[A-Za-z_][\\w.-]*:)?';
        const re = new RegExp(`<${prefix}${tagName}\\b[^>]*>`, 'g');
        re.lastIndex = from;
        let match;
        while ((match = re.exec(xml)) && match.index < to) {
            const attrs = xmlAttributes(match[0]);
            if (attributeName && attrs[attributeName] !== String(attributeValue)) continue;
            const name = localTagName(match[0]);
            const selfClosing = /\/\s*>$/.test(match[0]);
            if (selfClosing) {
                return { start: match.index, openEnd: re.lastIndex, end: re.lastIndex, open: match[0], name, selfClosing: true };
            }
            const close = `</${name}>`;
            const closeAt = xml.indexOf(close, re.lastIndex);
            if (closeAt < 0 || closeAt >= to) continue;
            return { start: match.index, openEnd: re.lastIndex, closeAt, end: closeAt + close.length, open: match[0], name, selfClosing: false };
        }
        return null;
    }

    function columnNumber(address) {
        const match = address.match(/^([A-Z]+)/);
        if (!match) throw new Error(`Invalid cell address: ${address}`);
        let value = 0;
        for (const char of match[1]) value = value * 26 + char.charCodeAt(0) - 64;
        return value;
    }

    function cellRange(xml, address, from = 0, to = xml.length) {
        return findElement(xml, 'c', 'r', address, from, to);
    }

    function setCellType(openTag, type) {
        let tag = openTag.replace(/\s+t\s*=\s*(?:"[^"]*"|'[^']*')/g, '').replace(/\/\s*>$/, '>');
        if (type) tag = tag.slice(0, -1) + ` t="${type}">`;
        return tag;
    }

    function formulaElement(inner) {
        const match = inner.match(/<((?:[A-Za-z_][\w.-]*:)?f)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/);
        if (!match) return null;
        return { name: match[1], open: `<${match[1]}${match[2]}>`, attrs: xmlAttributes(`<${match[1]}${match[2]}>`) };
    }

    function cellInner(edit, existingInner) {
        const existingFormula = formulaElement(existingInner);
        const isSharedMaster = existingFormula && existingFormula.attrs.t === 'shared' && existingFormula.attrs.ref;
        if (isSharedMaster && edit.kind !== 'formula') {
            throw new Error('This cell anchors a shared formula. Enter another formula starting with = to preserve the rest of the formula group.');
        }

        if (edit.kind === 'blank') return '';
        if (edit.kind === 'string') return `<is><t xml:space="preserve">${escapeXml(edit.value)}</t></is>`;
        if (edit.kind === 'number' || edit.kind === 'date') {
            const number = Number(edit.value);
            if (!Number.isFinite(number)) throw new Error('Enter a valid number for this cell.');
            return `<v>${String(number)}</v>`;
        }
        if (edit.kind === 'boolean') return `<v>${edit.value ? '1' : '0'}</v>`;
        if (edit.kind === 'formula') {
            const formula = String(edit.value).replace(/^=/, '');
            if (!formula.trim()) throw new Error('Enter a formula after the = sign.');
            const open = isSharedMaster ? existingFormula.open.replace(/\/\s*>$/, '>') : '<f>';
            const name = isSharedMaster ? existingFormula.name : 'f';
            return `${open}${escapeXml(formula)}</${name}><v></v>`;
        }
        throw new Error(`Unsupported cell value type: ${edit.kind}`);
    }

    function makeCell(openTag, inner, kind) {
        const type = kind === 'string' ? 'inlineStr' : kind === 'boolean' ? 'b' : null;
        return `${setCellType(openTag, type)}${inner}</${localTagName(openTag)}>`;
    }

    function insertCellIntoRow(xml, row, cellXml, targetColumn) {
        if (row.selfClosing) {
            const expanded = `${row.open.replace(/\/\s*>$/, '>')}${cellXml}</${row.name}>`;
            return xml.slice(0, row.start) + expanded + xml.slice(row.end);
        }
        const cells = new RegExp(`<(?:(?:[A-Za-z_][\\w.-]*):)?c\\b[^>]*>`, 'g');
        cells.lastIndex = row.openEnd;
        let match;
        while ((match = cells.exec(xml)) && match.index < row.closeAt) {
            const attrs = xmlAttributes(match[0]);
            if (attrs.r && columnNumber(attrs.r) > targetColumn) {
                return xml.slice(0, match.index) + cellXml + xml.slice(match.index);
            }
        }
        return xml.slice(0, row.closeAt) + cellXml + xml.slice(row.closeAt);
    }

    function insertCellIntoSheet(xml, address, cellXml) {
        const match = address.match(/^([A-Z]+)(\d+)$/);
        if (!match) throw new Error(`Invalid cell address: ${address}`);
        const rowNumber = Number(match[2]);
        const targetColumn = columnNumber(address);
        const row = findElement(xml, 'row', 'r', rowNumber);
        if (row) return insertCellIntoRow(xml, row, cellXml, targetColumn);

        const data = findElement(xml, 'sheetData');
        if (!data) throw new Error('The worksheet has no sheetData section.');
        const rowXml = `<row r="${rowNumber}">${cellXml}</row>`;
        if (data.selfClosing) {
            const expanded = `${data.open.replace(/\/\s*>$/, '>')}${rowXml}</sheetData>`;
            return xml.slice(0, data.start) + expanded + xml.slice(data.end);
        }

        const rows = /<(?:(?:[A-Za-z_][\w.-]*):)?row\b[^>]*>/g;
        rows.lastIndex = data.openEnd;
        let rowMatch;
        while ((rowMatch = rows.exec(xml)) && rowMatch.index < data.closeAt) {
            const attrs = xmlAttributes(rowMatch[0]);
            if (Number(attrs.r) > rowNumber) return xml.slice(0, rowMatch.index) + rowXml + xml.slice(rowMatch.index);
        }
        return xml.slice(0, data.closeAt) + rowXml + xml.slice(data.closeAt);
    }

    function columnName(number) {
        let name = '';
        for (let value = number; value > 0; value = Math.floor((value - 1) / 26)) {
            name = String.fromCharCode((value - 1) % 26 + 65) + name;
        }
        return name;
    }

    // The style index (s="…") of a cell, so a new cell can look like its neighbour.
    function cellStyleIndex(xml, address) {
        const cell = address && cellRange(xml, address);
        if (!cell) return null;
        const s = xmlAttributes(cell.open).s;
        return s !== undefined && /^\d+$/.test(s) ? Number(s) : null;
    }

    // Widens <dimension ref="A1:F20"> so it still covers every cell after new ones are added.
    function expandDimension(xml, address) {
        const dim = findElement(xml, 'dimension');
        if (!dim) return xml;
        const ref = xmlAttributes(dim.open).ref || '';
        const parts = ref.split(':');
        const cell = /^([A-Z]+)(\d+)$/;
        const start = cell.exec(parts[0]), end = cell.exec(parts[1] || parts[0]), add = cell.exec(address);
        if (!start || !end || !add) return xml;
        const maxCol = Math.max(columnNumber(end[1]), columnNumber(add[1]));
        const maxRow = Math.max(Number(end[2]), Number(add[2]));
        const next = `${parts[0]}:${columnName(maxCol)}${maxRow}`;
        if (next === ref) return xml;
        const tag = dim.open.replace(/\sref\s*=\s*(?:"[^"]*"|'[^']*')/, ` ref="${next}"`);
        return xml.slice(0, dim.start) + tag + xml.slice(dim.openEnd);
    }

    // Gives a column a width, unless the sheet already sets one for it.
    function ensureColumnWidth(xml, column, width) {
        const cols = findElement(xml, 'cols');
        const colTag = `<col min="${column}" max="${column}" width="${Number(width)}" customWidth="1"/>`;
        if (cols && !cols.selfClosing) {
            const re = /<(?:[A-Za-z_][\w.-]*:)?col\b[^>]*>/g;
            re.lastIndex = cols.openEnd;
            let match;
            while ((match = re.exec(xml)) && match.index < cols.closeAt) {
                const a = xmlAttributes(match[0]);
                if (Number(a.min) <= column && column <= Number(a.max)) return xml;
            }
            const prefix = (cols.name.match(/^(.*:)/) || ['', ''])[1];
            return xml.slice(0, cols.closeAt) + colTag.replace('<col', `<${prefix}col`) + xml.slice(cols.closeAt);
        }
        if (cols) return xml; // <cols/> with nothing in it is unusual: leave the sheet alone.
        const data = findElement(xml, 'sheetData');
        if (!data) return xml;
        const prefix = (data.name.match(/^(.*:)/) || ['', ''])[1];
        return xml.slice(0, data.start) + `<${prefix}cols>${colTag.replace('<col', `<${prefix}col`)}</${prefix}cols>` + xml.slice(data.start);
    }

    function patchCellXml(xml, address, edit) {
        const current = cellRange(xml, address);
        if (!current) {
            const style = Number.isInteger(edit.style) ? ` s="${edit.style}"` : '';
            const cell = makeCell(`<c r="${address}"${style}>`, cellInner(edit, ''), edit.kind);
            return expandDimension(insertCellIntoSheet(xml, address, cell), address);
        }
        const inner = current.selfClosing ? '' : xml.slice(current.openEnd, current.closeAt);
        const replacement = makeCell(current.open, cellInner(edit, inner), edit.kind);
        return xml.slice(0, current.start) + replacement + xml.slice(current.end);
    }

    function relationshipTarget(target) {
        const parts = target.replace(/\\/g, '/').split('/');
        const resolved = target.startsWith('/') ? [] : ['xl'];
        for (const part of parts) {
            if (!part || part === '.') continue;
            if (part === '..') resolved.pop();
            else resolved.push(part);
        }
        return resolved.join('/');
    }

    function sheetPaths(workbookXml, relationshipsXml) {
        const relationships = new Map();
        const relRe = /<Relationship\b[^>]*\/?>/g;
        let match;
        while ((match = relRe.exec(relationshipsXml))) {
            const attrs = xmlAttributes(match[0]);
            if (attrs.Id && attrs.Target) relationships.set(attrs.Id, relationshipTarget(decodeXml(attrs.Target)));
        }

        const paths = new Map();
        const sheetsBlock = workbookXml.match(/<sheets\b[^>]*>([\s\S]*?)<\/sheets>/);
        if (!sheetsBlock) throw new Error('The workbook has no sheet list.');
        const sheetRe = /<sheet\b[^>]*\/?>/g;
        while ((match = sheetRe.exec(sheetsBlock[1]))) {
            const attrs = xmlAttributes(match[0]);
            const id = attrs['r:id'] || attrs.id;
            const path = relationships.get(id);
            if (attrs.name && path) paths.set(decodeXml(attrs.name), path);
        }
        return paths;
    }

    function setCalculationOnLoad(xml) {
        const calc = findElement(xml, 'calcPr');
        if (calc) {
            let tag = calc.open.replace(/\s+(?:fullCalcOnLoad|forceFullCalc)\s*=\s*(?:"[^"]*"|'[^']*')/g, '');
            tag = tag.replace(/\/\s*>$/, '>');
            tag = tag.slice(0, -1) + ' fullCalcOnLoad="1" forceFullCalc="1">';
            if (calc.selfClosing) return xml.slice(0, calc.start) + tag.replace(/>$/, '/>') + xml.slice(calc.end);
            return xml.slice(0, calc.start) + tag + xml.slice(calc.openEnd);
        }
        return xml.replace('</workbook>', '<calcPr fullCalcOnLoad="1" forceFullCalc="1"/></workbook>');
    }

    const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const MAIN_NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
    const WORKSHEET_REL = `${REL_NS}/worksheet`;
    const WORKSHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';

    function validateSheetName(name, existingNames) {
        const clean = String(name || '').trim();
        if (!clean) throw new Error('Enter a name for the new tab.');
        if (clean.length > 31) throw new Error('Tab names can be at most 31 characters.');
        if (/[\[\]:*?\/\\]/.test(clean)) throw new Error('Tab names cannot contain [ ] : * ? / \\');
        if (/^'|'$/.test(clean)) throw new Error('Tab names cannot start or end with an apostrophe.');
        if (clean.toLowerCase() === 'history') throw new Error('"History" is reserved by Excel.');
        if ([...existingNames].some(n => n.toLowerCase() === clean.toLowerCase())) throw new Error(`A tab named "${clean}" already exists.`);
        return clean;
    }

    // Builds the XML of a brand-new worksheet: a frozen heading row, then the data.
    function buildSheetXml(rows, { headerStyle = null, bodyStyle = null, widths = [] } = {}) {
        let maxCol = 1;
        const rowXml = rows.map((row, r) => {
            const style = r === 0 ? headerStyle : bodyStyle;
            const s = Number.isInteger(style) ? ` s="${style}"` : '';
            const cells = row.map((value, c) => {
                const address = `${columnName(c + 1)}${r + 1}`;
                if (value === null || value === undefined || value === '') return s ? `<c r="${address}"${s}/>` : '';
                maxCol = Math.max(maxCol, c + 1);
                if (typeof value === 'number' && Number.isFinite(value)) return `<c r="${address}"${s}><v>${value}</v></c>`;
                return `<c r="${address}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
            }).join('');
            maxCol = Math.max(maxCol, row.length);
            return `<row r="${r + 1}">${cells}</row>`;
        }).join('');
        const cols = widths.length
            ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Number(w) || 12}" customWidth="1"/>`).join('')}</cols>`
            : '';
        const frozen = rows.length > 1
            ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>';
        return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
            `<worksheet xmlns="${MAIN_NS}" xmlns:r="${REL_NS}">` +
            `<dimension ref="A1:${columnName(maxCol)}${Math.max(rows.length, 1)}"/>${frozen}` +
            `<sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rowXml}</sheetData>` +
            '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>';
    }

    // Adds a worksheet to the package: its part, the workbook's sheet list, the relationship and the content type.
    // Nothing that already exists is moved or renumbered, so formulas and named ranges keep pointing where they did.
    function addSheetToPackage(zip, xml, sheet) {
        const name = validateSheetName(sheet.name, sheetPaths(xml.workbook, xml.rels).keys());

        let n = 1;
        while (zip.file(`xl/worksheets/sheet${n}.xml`)) n++;
        const path = `xl/worksheets/sheet${n}.xml`;

        const ids = new Set();
        xml.rels.replace(/\bId\s*=\s*"([^"]*)"/g, (_, id) => ids.add(id));
        let r = ids.size + 1;
        while (ids.has(`rId${r}`)) r++;
        const rid = `rId${r}`;

        let sheetId = 0;
        xml.workbook.replace(/<(?:[A-Za-z_][\w.-]*:)?sheet\b[^>]*>/g, tag => {
            sheetId = Math.max(sheetId, Number(xmlAttributes(tag).sheetId) || 0);
            return tag;
        });
        sheetId++;

        const sheetsClose = xml.workbook.match(/<\/((?:[A-Za-z_][\w.-]*:)?)sheets>/);
        if (!sheetsClose) throw new Error('The workbook has no sheet list.');
        const prefix = sheetsClose[1];
        const entry = `<${prefix}sheet xmlns:r="${REL_NS}" name="${escapeXml(name)}" sheetId="${sheetId}" r:id="${rid}"/>`;
        xml.workbook = xml.workbook.replace(sheetsClose[0], entry + sheetsClose[0]);

        if (!/<\/Relationships>/.test(xml.rels)) throw new Error('The workbook relationships are damaged.');
        xml.rels = xml.rels.replace('</Relationships>',
            `<Relationship Id="${rid}" Type="${WORKSHEET_REL}" Target="worksheets/sheet${n}.xml"/></Relationships>`);

        if (!/<\/Types>/.test(xml.types)) throw new Error('The workbook content list is damaged.');
        xml.types = xml.types.replace('</Types>', `<Override PartName="/${path}" ContentType="${WORKSHEET_TYPE}"/></Types>`);

        zip.file(path, buildSheetXml(sheet.rows || [], sheet));
        return name;
    }

    async function readSheetXml(zip, paths, sheetName) {
        const path = paths.get(sheetName);
        const file = path && zip.file(path);
        return file ? file.async('string') : null;
    }

    // options.newSheets: [{ name, rows, widths, headerStyleFrom: {sheet, address}, bodyStyleFrom: {sheet, address} }]
    // An edit may carry styleFrom: an address on the same sheet whose look a newly created cell copies.
    // options.columnWidths: { [sheetName]: { [columnNumber]: width } } for columns that were added.
    async function patchWorkbook(buffer, editsBySheet, JSZip, options = {}) {
        if (!JSZip || typeof JSZip.loadAsync !== 'function') throw new Error('The workbook editing library has not loaded.');
        const zip = await JSZip.loadAsync(buffer);
        const workbookFile = zip.file('xl/workbook.xml');
        const relationshipsFile = zip.file('xl/_rels/workbook.xml.rels');
        if (!workbookFile || !relationshipsFile) throw new Error('This is not a supported .xlsx workbook.');

        const workbookXml = await workbookFile.async('string');
        const relationshipsXml = await relationshipsFile.async('string');
        let paths = sheetPaths(workbookXml, relationshipsXml);
        let editCount = 0;

        const newSheets = options.newSheets || [];
        if (newSheets.length) {
            const typesFile = zip.file('[Content_Types].xml');
            if (!typesFile) throw new Error('This is not a supported .xlsx workbook.');
            const xml = { workbook: workbookXml, rels: relationshipsXml, types: await typesFile.async('string') };
            for (const sheet of newSheets) {
                // Style indexes belong to the whole workbook, so a new tab can borrow an existing tab's heading look.
                const styleOf = async from => {
                    if (!from) return null;
                    const source = await readSheetXml(zip, paths, from.sheet);
                    return source ? cellStyleIndex(source, from.address) : null;
                };
                addSheetToPackage(zip, xml, {
                    ...sheet,
                    headerStyle: await styleOf(sheet.headerStyleFrom),
                    bodyStyle: await styleOf(sheet.bodyStyleFrom),
                });
            }
            zip.file('xl/_rels/workbook.xml.rels', xml.rels, { createFolders: false });
            zip.file('[Content_Types].xml', xml.types, { createFolders: false });
            zip.file('xl/workbook.xml', xml.workbook, { createFolders: false });
            paths = sheetPaths(xml.workbook, xml.rels);
        }

        const sheetNames = new Set([...Object.keys(editsBySheet), ...Object.keys(options.columnWidths || {})]);
        for (const sheetName of sheetNames) {
            const edits = editsBySheet[sheetName] || [];
            const widths = (options.columnWidths || {})[sheetName] || {};
            if (!edits.length && !Object.keys(widths).length) continue;
            const path = paths.get(sheetName);
            if (!path) throw new Error(`Worksheet "${sheetName}" could not be found.`);
            const file = zip.file(path);
            if (!file) throw new Error(`Worksheet file for "${sheetName}" is missing.`);
            const original = await file.async('string');
            let xml = original;
            for (const edit of edits) {
                const style = edit.styleFrom ? cellStyleIndex(original, edit.styleFrom) : null;
                xml = patchCellXml(xml, edit.address, { ...edit, style });
                editCount++;
            }
            for (const [column, width] of Object.entries(widths)) xml = ensureColumnWidth(xml, Number(column), width);
            zip.file(path, xml, { createFolders: false });
        }

        if (editCount) {
            const current = await zip.file('xl/workbook.xml').async('string');
            zip.file('xl/workbook.xml', setCalculationOnLoad(current), { createFolders: false });
        }
        return zip.generateAsync({
            type: 'arraybuffer',
            compression: 'DEFLATE',
            compressionOptions: { level: 6 },
        });
    }

    return { patchCellXml, patchWorkbook, validateSheetName, buildSheetXml, ensureColumnWidth, cellStyleIndex };
});
