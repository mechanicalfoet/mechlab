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
