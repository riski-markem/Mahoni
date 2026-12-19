'use strict';

function triggerDownload(filename, content, mimeType) {
  var blob = new Blob(Array.isArray(content) ? content : [content], { type: mimeType });
  var url = URL.createObjectURL(blob);
  var link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

function timestampForFilename() {
  var d = new Date();
  return dateStamp(d) + '-' + pad(d.getHours(), 2) + pad(d.getMinutes(), 2);
}

var XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
var CRC_TABLE = null;

function crc32(bytes) {
  if (!CRC_TABLE) {
    CRC_TABLE = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  var crc = 0xffffffff;
  for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(files) {
  var encoder = new TextEncoder();
  var parts = [];
  var central = [];
  var offset = 0;
  files.forEach(function (file) {
    var name = encoder.encode(file.name);
    var data = encoder.encode(file.content);
    var crc = crc32(data);
    var local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(10, 0, true);
    local.setUint16(12, 0x21, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    var entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(14, 0x21, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, data.length, true);
    entry.setUint32(24, data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + data.length;
  });
  var centralSize = 0;
  central.forEach(function (chunk) { centralSize += chunk.length; });
  var end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return parts.concat(central, [new Uint8Array(end.buffer)]);
}

function xmlEscape(value) {
  return String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function columnName(index) {
  var name = '';
  var n = index + 1;
  while (n > 0) {
    var rest = (n - 1) % 26;
    name = String.fromCharCode(65 + rest) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

var XLSX_STYLE = { header: 1, text: 2, money: 3, count: 4, totalText: 5, totalMoney: 6, totalCount: 7 };

function xlsxStyles() {
  var border = '<border><left style="thin"><color rgb="FFCBD5CF"/></left><right style="thin"><color rgb="FFCBD5CF"/></right><top style="thin"><color rgb="FFCBD5CF"/></top><bottom style="thin"><color rgb="FFCBD5CF"/></bottom><diagonal/></border>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;Rp &quot;#,##0"/></numFmts>' +
    '<fonts count="3">' +
    '<font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/></font>' +
    '</fonts>' +
    '<fills count="4">' +
    '<fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FF064E32"/><bgColor indexed="64"/></patternFill></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/><bgColor indexed="64"/></patternFill></fill>' +
    '</fills>' +
    '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' + border + '</borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="8">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>' +
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '<xf numFmtId="3" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>' +
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>';
}

function xlsxCell(ref, value, style) {
  if (value === null || value === undefined || value === '') return '<c r="' + ref + '" s="' + style + '"/>';
  if (typeof value === 'number' && isFinite(value)) return '<c r="' + ref + '" s="' + style + '"><v>' + value + '</v></c>';
  return '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + xmlEscape(value) + '</t></is></c>';
}

function xlsxSheet(columns, rows) {
  var lastCol = columnName(columns.length - 1);
  var xml = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<sheetViews><sheetView workbookViewId="0" showGridLines="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
    '<sheetFormatPr defaultRowHeight="18"/>',
    '<cols>'];
  columns.forEach(function (col, i) {
    xml.push('<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + col.width + '" customWidth="1"/>');
  });
  xml.push('</cols><sheetData>');
  xml.push('<row r="1" ht="26" customHeight="1">');
  columns.forEach(function (col, i) {
    xml.push(xlsxCell(columnName(i) + '1', col.header, XLSX_STYLE.header));
  });
  xml.push('</row>');
  rows.forEach(function (row, r) {
    var rowNumber = r + 2;
    xml.push('<row r="' + rowNumber + '">');
    columns.forEach(function (col, i) {
      var style = col.type === 'money' ? XLSX_STYLE.money : col.type === 'count' ? XLSX_STYLE.count : XLSX_STYLE.text;
      xml.push(xlsxCell(columnName(i) + rowNumber, row[i], style));
    });
    xml.push('</row>');
  });
  var totalRow = rows.length + 2;
  var hasTotals = columns.some(function (col) { return col.total; });
  if (hasTotals) {
    xml.push('<row r="' + totalRow + '">');
    columns.forEach(function (col, i) {
      var ref = columnName(i) + totalRow;
      if (i === 0) {
        xml.push(xlsxCell(ref, 'TOTAL', XLSX_STYLE.totalText));
      } else if (col.total) {
        var sum = 0;
        rows.forEach(function (row) { sum += Number(row[i]) || 0; });
        xml.push(xlsxCell(ref, sum, col.type === 'money' ? XLSX_STYLE.totalMoney : XLSX_STYLE.totalCount));
      } else {
        xml.push(xlsxCell(ref, '', XLSX_STYLE.totalText));
      }
    });
    xml.push('</row>');
  }
  xml.push('</sheetData>');
  xml.push('<autoFilter ref="A1:' + lastCol + (rows.length + 1) + '"/>');
  xml.push('<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>');
  xml.push('<pageSetup orientation="landscape" fitToHeight="0"/>');
  xml.push('</worksheet>');
  return xml.join('');
}

function exportWorkbook(filename, sheets) {
  var used = {};
  var names = sheets.map(function (sheet, i) {
    var base = String(sheet.name).replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 28) || 'Sheet ' + (i + 1);
    var name = base;
    var n = 2;
    while (used[name.toLowerCase()]) name = base + ' ' + n++;
    used[name.toLowerCase()] = true;
    return xmlEscape(name);
  });
  var overrides = sheets.map(function (sheet, i) {
    return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
  }).join('');
  var sheetTags = names.map(function (name, i) {
    return '<sheet name="' + name + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>';
  }).join('');
  var rels = sheets.map(function (sheet, i) {
    return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>';
  }).join('');
  var files = [
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + overrides + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'
    },
    {
      name: '_rels/.rels',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    },
    {
      name: 'xl/workbook.xml',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheetTags + '</sheets></workbook>'
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + rels + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'
    },
    { name: 'xl/styles.xml', content: xlsxStyles() }
  ];
  sheets.forEach(function (sheet, i) {
    files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', content: xlsxSheet(sheet.columns, sheet.rows) });
  });
  triggerDownload(filename, buildZip(files), XLSX_MIME);
}

function exportXLSX(filename, sheetName, columns, rows) {
  exportWorkbook(filename, [{ name: sheetName, columns: columns, rows: rows }]);
}
