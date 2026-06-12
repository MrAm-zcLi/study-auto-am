/**
 * 考试宝题库提取器 — Stage 2: OCR题目截图 + 生成5列Excel
 *
 * 用法: node ocr_and_excel.js <questions_raw.json> <output.xlsx>
 * 示例: node ocr_and_excel.js ./output/questions_raw.json ./output/考试真题.xlsx
 *
 * Excel输出格式（5列）:
 *   序号 | 题目 | 选项 | 答案 | 解析
 *   - 选项列：所有选项合并在一个单元格，用换行分隔，如 "A.xxx\nB.xxx\nC.xxx\nD.xxx"
 *   - 答案列：仅正确答案字母，如 "A"
 *   - 解析列：AI解析内容（去除冗余信息）
 */

const fs = require('fs');
const path = require('path');
const Tesseract = require('tesseract.js');
const XLSX = require('xlsx');

/**
 * 从答案文本中分离正确答案字母和解析内容
 */
function parseAnswer(answerText) {
    if (!answerText) return { correctAnswer: '', explanation: '' };

    // 提取正确答案（如 "正确答案 A"）
    const answerMatch = answerText.match(/正确答案\s*([A-D])/);
    const correctAnswer = answerMatch ? answerMatch[1] : '';

    // 提取解析部分
    let explanation = '';
    const parseStart = answerText.indexOf('AI解析');
    if (parseStart >= 0) {
        explanation = answerText.substring(parseStart).trim();
    } else {
        const simpleMatch = answerText.match(/解析[\s\n]+(.+)/s);
        if (simpleMatch) {
            explanation = simpleMatch[1].trim();
        } else {
            explanation = answerText;
        }
    }

    // 清理解析中的冗余信息
    explanation = explanation
        .replace(/开通VIP查看完整解析.*/gs, '')
        .replace(/本解析由AI生成.*/g, '')
        .replace(/难度\s*\n\s*来源\s*\n.*$/gm, '')
        .replace(/纠错\s*\n.*?\n/g, '')
        .replace(/本人作答：.*?\n/g, '')
        .replace(/全站作答：.*?\n/g, '')
        .trim();

    return { correctAnswer, explanation };
}

/**
 * 将选项数组合并为一个单元格文本
 * 如 ["A.xxx", "B.yyy"] → "A.xxx\nB.yyy"
 */
function mergeOptions(options) {
    if (!options || options.length === 0) return '';
    return options.join('\n');
}

/**
 * 清洗OCR文本
 */
function cleanOcrText(rawText) {
    if (!rawText) return '';

    let text = rawText
        .replace(/([\u4e00-\u9fff])\s+([\u4e00-\u9fff])/g, '$1$2')
        .replace(/^\d+\/\d+[、，,\s]*/, '')
        .replace(/首页\s*["""].*?(?:APP下载|开通会员).*?$/g, '')
        .replace(/题库\s*集市.*$/g, '')
        .replace(/\s*\?\s*$/, '？')
        .replace(/\s*\.\s*$/, '。')
        .trim();

    return text;
}

/**
 * 生成5列Excel: 序号 | 题目 | 选项 | 答案 | 解析
 */
function generateExcel(questions, outputPath) {
    const rows = [];

    // 表头（5列）
    rows.push(['序号', '题目', '选项', '答案', '解析']);

    for (const q of questions) {
        const { correctAnswer, explanation } = parseAnswer(q.answerText || '');
        const optionsText = mergeOptions(q.options || []);

        rows.push([
            q.index || '',
            q.ocrText || '',
            optionsText,
            correctAnswer,
            explanation
        ]);
    }

    const ws = XLSX.utils.aoa_to_sheet(rows);

    // 设置列宽
    ws['!cols'] = [
        { wch: 6 },   // 序号
        { wch: 70 },  // 题目
        { wch: 50 },  // 选项
        { wch: 8 },   // 答案
        { wch: 80 }   // 解析
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '题目');
    XLSX.writeFile(wb, outputPath);

    return rows.length - 1;
}

async function main() {
    const args = process.argv.slice(2);
    if (args.length < 2) {
        console.error('用法: node ocr_and_excel.js <questions_raw.json> <output.xlsx>');
        process.exit(1);
    }

    const rawDataFile = path.resolve(args[0]);
    const outputExcel = path.resolve(args[1]);

    console.log('=== 考试宝 OCR + Excel 生成 ===');
    console.log(`数据文件: ${rawDataFile}`);
    console.log(`输出文件: ${outputExcel}`);

    if (!fs.existsSync(rawDataFile)) {
        console.error(`错误: 找不到数据文件 ${rawDataFile}`);
        process.exit(1);
    }
    const questions = JSON.parse(fs.readFileSync(rawDataFile, 'utf-8'));
    console.log(`读取到 ${questions.length} 道题目`);

    let withScreenshot = 0;
    let withOptions = 0;
    let withAnswer = 0;

    // OCR每道题目的截图
    console.log('\n开始OCR识别题目文字...');
    for (let i = 0; i < questions.length; i++) {
        const q = questions[i];

        if (q.options && q.options.length > 0) withOptions++;
        if (q.answerText && q.answerText.length > 0) withAnswer++;

        if (!q.screenshotFile || !fs.existsSync(q.screenshotFile)) {
            q.ocrText = '';
            continue;
        }

        withScreenshot++;

        try {
            const result = await Tesseract.recognize(q.screenshotFile, 'chi_sim+eng', {
                logger: () => {}
            });
            q.ocrText = cleanOcrText(result.data.text);
        } catch (err) {
            console.error(`  第${q.index}题OCR失败:`, err.message);
            q.ocrText = '';
        }

        if ((i + 1) % 20 === 0) {
            console.log(`  OCR进度: ${i + 1}/${questions.length}`);
        }
    }

    console.log(`\nOCR完成:`);
    console.log(`  成功识别: ${withScreenshot} 题`);
    console.log(`  有选项: ${withOptions} 题`);
    console.log(`  有答案: ${withAnswer} 题`);

    // 生成Excel
    console.log('\n生成Excel（5列格式: 序号|题目|选项|答案|解析）...');
    const rowCount = generateExcel(questions, outputExcel);
    console.log(`✅ Excel已生成: ${outputExcel}`);
    console.log(`   共 ${rowCount} 行数据（不含表头）`);

    // 保存完整JSON
    const fullJsonPath = rawDataFile.replace('_raw.json', '_full.json');
    fs.writeFileSync(fullJsonPath, JSON.stringify(questions, null, 2), 'utf-8');
    console.log(`   完整JSON: ${fullJsonPath}`);
}

main().catch(err => {
    console.error('脚本错误:', err);
    process.exit(1);
});
