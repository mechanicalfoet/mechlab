const assert = require('node:assert/strict');
const test = require('node:test');
const JSZip = require('jszip');
const { patchCellXml, patchWorkbook } = require('../public/workbook-editor-core.js');

test('updates a cell value without changing its style or neighboring cells', () => {
    const xml = '<worksheet><sheetData><row r="1"><c r="A1" s="7" t="s"><v>0</v></c><c r="B1"><v>2</v></c></row></sheetData></worksheet>';
    const result = patchCellXml(xml, 'A1', { kind: 'string', value: 'R&D <asset>' });

    assert.match(result, /<c r="A1" s="7" t="inlineStr"><is><t xml:space="preserve">R&amp;D &lt;asset&gt;<\/t><\/is><\/c>/);
    assert.ok(result.includes('<c r="B1"><v>2</v></c>'));
});

test('inserts a newly edited blank cell in column order', () => {
    const xml = '<worksheet><sheetData><row r="1"><c r="A1"/><c r="C1"><v>3</v></c></row></sheetData></worksheet>';
    const result = patchCellXml(xml, 'B1', { kind: 'number', value: '2' });

    assert.ok(result.indexOf('r="A1"') < result.indexOf('r="B1"'));
    assert.ok(result.indexOf('r="B1"') < result.indexOf('r="C1"'));
});

test('preserves shared formula anchors when editing formulas and prevents breaking them', () => {
    const xml = '<worksheet><sheetData><row r="1"><c r="A1"><f t="shared" ref="A1:A2" si="0">B1+C1</f><v>2</v></c></row></sheetData></worksheet>';

    assert.throws(() => patchCellXml(xml, 'A1', { kind: 'number', value: '5' }), /shared formula/);
    const result = patchCellXml(xml, 'A1', { kind: 'formula', value: 'B1-C1' });
    assert.match(result, /<f t="shared" ref="A1:A2" si="0">B1-C1<\/f><v><\/v>/);
});

test('patches workbook cells while preserving unrelated zip entries', async () => {
    const sourceZip = new JSZip();
    sourceZip.file('xl/workbook.xml', '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Room &amp; Lab" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="1"/></workbook>');
    sourceZip.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>');
    sourceZip.file('xl/worksheets/sheet1.xml', '<worksheet><dimension ref="A1:B1"/><sheetData><row r="1"><c r="A1" s="4" t="inlineStr"><is><t>old</t></is></c><c r="B1"><v>2</v></c></row></sheetData></worksheet>');
    sourceZip.file('xl/comments1.xml', '<comments>keep comments</comments>');
    sourceZip.file('xl/media/image1.png', Buffer.from([1, 2, 3, 4]));
    const original = await sourceZip.generateAsync({ type: 'arraybuffer' });

    const output = await patchWorkbook(original, {
        'Room & Lab': [{ address: 'A1', kind: 'string', value: 'new' }],
    }, JSZip);
    const resultZip = await JSZip.loadAsync(output);
    const sheetXml = await resultZip.file('xl/worksheets/sheet1.xml').async('string');
    const workbookXml = await resultZip.file('xl/workbook.xml').async('string');

    assert.match(sheetXml, /<c r="A1" s="4" t="inlineStr"><is><t xml:space="preserve">new<\/t><\/is><\/c>/);
    assert.match(workbookXml, /fullCalcOnLoad="1" forceFullCalc="1"/);
    assert.equal(await resultZip.file('xl/comments1.xml').async('string'), '<comments>keep comments</comments>');
    assert.deepEqual(
        await resultZip.file('xl/media/image1.png').async('uint8array'),
        new Uint8Array([1, 2, 3, 4]),
    );
});

test('adds a new tab and a styled column without touching existing parts', async () => {
    const sourceZip = new JSZip();
    sourceZip.file('[Content_Types].xml', '<Types><Override PartName="/xl/worksheets/sheet1.xml" ContentType="x"/></Types>');
    sourceZip.file('xl/workbook.xml', '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="N101A" sheetId="3" r:id="rId1"/></sheets></workbook>');
    sourceZip.file('xl/_rels/workbook.xml.rels', '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="styles.xml"/></Relationships>');
    const sheet1 = '<worksheet><dimension ref="A1:B2"/><sheetData><row r="1"><c r="A1" s="9" t="inlineStr"><is><t>Description of Stock Items</t></is></c><c r="B1" s="9"/></row><row r="2"><c r="A2" s="5"><v>1</v></c></row></sheetData></worksheet>';
    sourceZip.file('xl/worksheets/sheet1.xml', sheet1);
    const original = await sourceZip.generateAsync({ type: 'arraybuffer' });

    const output = await patchWorkbook(original, {
        N101A: [{ address: 'C1', kind: 'string', value: 'Condition', styleFrom: 'B1' }],
        'Teaching Materials': [{ address: 'B2', kind: 'string', value: 'Marker' }],
    }, JSZip, {
        newSheets: [{ name: 'Teaching Materials', rows: [['Location', 'Item Name'], ['N101A', 'Pen']], widths: [12, 40], headerStyleFrom: { sheet: 'N101A', address: 'A1' } }],
        columnWidths: { N101A: { 3: 18 } },
    });
    const zip = await JSZip.loadAsync(output);
    const wb = await zip.file('xl/workbook.xml').async('string');
    const rels = await zip.file('xl/_rels/workbook.xml.rels').async('string');
    const types = await zip.file('[Content_Types].xml').async('string');
    const s1 = await zip.file('xl/worksheets/sheet1.xml').async('string');
    const s2 = await zip.file('xl/worksheets/sheet2.xml').async('string');

    assert.match(wb, /<sheet name="N101A" sheetId="3" r:id="rId1"\/>/);
    assert.match(wb, /name="Teaching Materials" sheetId="4" r:id="rId3"/);
    assert.match(rels, /Id="rId3"[^>]*Target="worksheets\/sheet2.xml"/);
    assert.match(types, /PartName="\/xl\/worksheets\/sheet2.xml"/);
    assert.match(s1, /<c r="C1" s="9" t="inlineStr"><is><t xml:space="preserve">Condition<\/t><\/is><\/c><\/row>/);
    assert.match(s1, /<dimension ref="A1:C2"\/>/);
    assert.match(s1, /<cols><col min="3" max="3" width="18" customWidth="1"\/><\/cols><sheetData>/);
    assert.match(s2, /<c r="A1" s="9" t="inlineStr"><is><t xml:space="preserve">Location<\/t>/);
    assert.match(s2, /<c r="B2" t="inlineStr"><is><t xml:space="preserve">Marker<\/t>/);
    assert.ok(s1.includes('<c r="A1" s="9" t="inlineStr"><is><t>Description of Stock Items</t></is></c>'));
});

test('refuses a duplicate or invalid tab name', async () => {
    const { validateSheetName } = require('../public/workbook-editor-core.js');
    assert.throws(() => validateSheetName('n101a', ['N101A']), /already exists/);
    assert.throws(() => validateSheetName('a/b', []), /cannot contain/);
    assert.equal(validateSheetName('  Notes ', []), 'Notes');
});
