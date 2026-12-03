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

    function patchCellXml(xml, address, edit) {
        const current = cellRange(xml, address);
        if (!current) {
            const cell = makeCell(`<c r="${address}">`, cellInner(edit, ''), edit.kind);
            return insertCellIntoSheet(xml, address, cell);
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

    async function patchWorkbook(buffer, editsBySheet, JSZip) {
        if (!JSZip || typeof JSZip.loadAsync !== 'function') throw new Error('The workbook editing library has not loaded.');
        const zip = await JSZip.loadAsync(buffer);
        const workbookFile = zip.file('xl/workbook.xml');
        const relationshipsFile = zip.file('xl/_rels/workbook.xml.rels');
        if (!workbookFile || !relationshipsFile) throw new Error('This is not a supported .xlsx workbook.');

        const workbookXml = await workbookFile.async('string');
        const relationshipsXml = await relationshipsFile.async('string');
        const paths = sheetPaths(workbookXml, relationshipsXml);
        let editCount = 0;

        for (const [sheetName, edits] of Object.entries(editsBySheet)) {
            if (!edits.length) continue;
            const path = paths.get(sheetName);
            if (!path) throw new Error(`Worksheet "${sheetName}" could not be found.`);
            const file = zip.file(path);
            if (!file) throw new Error(`Worksheet file for "${sheetName}" is missing.`);
            let xml = await file.async('string');
            for (const edit of edits) {
                xml = patchCellXml(xml, edit.address, edit);
                editCount++;
            }
            zip.file(path, xml, { createFolders: false });
        }

        if (editCount) zip.file('xl/workbook.xml', setCalculationOnLoad(workbookXml), { createFolders: false });
        return zip.generateAsync({
            type: 'arraybuffer',
            compression: 'DEFLATE',
            compressionOptions: { level: 6 },
        });
    }

    return { patchCellXml, patchWorkbook };
});
