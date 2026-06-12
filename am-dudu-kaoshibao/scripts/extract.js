/**
 * 考试宝题库提取器 — Stage 1: 逐题点击提取 + 题目截图
 *
 * 用法: node extract.js <exam-url> <total-questions> <output-dir>
 * 示例: node extract.js "https://www.kaoshibao.com/online/?paperId=..." 245 ./output
 *
 * 工作流程:
 *   1. 启动Chrome浏览器
 *   2. 打开考试页面
 *   3. 等待 go_signal.txt 信号文件（由代理在用户登录后创建）
 *   4. 逐题: 截图题目 → 提取选项/答案 → 点下一题
 *   5. 保存原始数据到 questions_raw.json
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function main() {
    const args = process.argv.slice(2);
    if (args.length < 3) {
        console.error('用法: node extract.js <exam-url> <total-questions> <output-dir>');
        process.exit(1);
    }

    const examUrl = args[0];
    const totalQuestions = parseInt(args[1]);
    const outputDir = path.resolve(args[2]);
    const screenshotDir = path.join(outputDir, 'question_screenshots');
    const signalFile = path.join(outputDir, 'go_signal.txt');
    const rawDataFile = path.join(outputDir, 'questions_raw.json');

    // 确保目录存在
    if (!fs.existsSync(screenshotDir)) {
        fs.mkdirSync(screenshotDir, { recursive: true });
    }

    // 删除旧信号文件
    if (fs.existsSync(signalFile)) {
        fs.unlinkSync(signalFile);
    }

    console.log('=== 考试宝题库提取器 ===');
    console.log(`URL: ${examUrl}`);
    console.log(`总题数: ${totalQuestions}`);
    console.log(`输出目录: ${outputDir}`);

    // 启动Chrome
    console.log('\n[1/4] 启动Chrome浏览器...');
    const browser = await chromium.launch({
        headless: false,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    const context = await browser.newContext({
        viewport: { width: 1400, height: 900 }
    });
    const page = await context.newPage();

    // 打开考试页面
    console.log('[2/4] 打开考试页面...');
    await page.goto(examUrl, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(3000);

    console.log('\n========================================');
    console.log('  ⚠️  请在Chrome中完成以下操作：');
    console.log('  1. 登录考试宝');
    console.log('  2. 确保能看到第1题');
    console.log('  3. 开启"背题模式"（右侧设置）');
    console.log('  4. 关闭"答对自动下一题"');
    console.log('  完成后告诉代理"登录好了"');
    console.log('========================================\n');

    // 等待信号文件
    console.log('[3/4] 等待用户登录确认信号...');
    let waited = 0;
    while (!fs.existsSync(signalFile)) {
        await new Promise(r => setTimeout(r, 2000));
        waited += 2;
        if (waited % 30 === 0) {
            console.log(`   等待中... (${waited}秒)`);
        }
        if (waited > 600) {
            console.error('等待超时（10分钟），请确认是否已完成登录');
            await browser.close();
            process.exit(1);
        }
    }
    console.log('   收到信号，开始提取！');
    fs.unlinkSync(signalFile);

    // 开始逐题提取
    console.log(`[4/4] 开始逐题提取（共 ${totalQuestions} 题）...`);
    const questions = [];
    const startTime = Date.now();

    for (let i = 1; i <= totalQuestions; i++) {
        try {
            // 等待页面稳定
            await page.waitForTimeout(500);

            // ===== 1. 截图题目区域 =====
            const titleEl = await page.$('.qusetion-title');
            let screenshotFile = '';
            if (titleEl) {
                screenshotFile = path.join(screenshotDir, `q${i}.png`);
                await titleEl.screenshot({ path: screenshotFile });
            }

            // ===== 2. 从DOM提取选项和答案（不受字体反爬影响）=====
            const domData = await page.evaluate(() => {
                // 选项
                const optionEls = document.querySelectorAll('.options-w .option');
                const options = [];
                optionEls.forEach(el => {
                    const text = el.textContent.trim();
                    if (text) options.push(text);
                });

                // 答案（背题模式下可见）
                const answerEl = document.querySelector('.answer-t');
                const answerText = answerEl ? answerEl.textContent.trim() : '';

                return { options, answerText };
            });

            questions.push({
                index: i,
                options: domData.options,
                answerText: domData.answerText,
                screenshotFile: screenshotFile
            });

            // 进度报告
            if (i % 20 === 0 || i === totalQuestions) {
                const elapsed = Math.round((Date.now() - startTime) / 1000);
                const rate = Math.round(i / elapsed * 10) / 10;
                console.log(`   进度: ${i}/${totalQuestions} | 耗时: ${elapsed}秒 | 速度: ${rate}题/秒`);
            }

            // ===== 3. 点击下一题 =====
            if (i < totalQuestions) {
                const nextBtn = await page.$('.next-btn');
                if (nextBtn) {
                    await nextBtn.click();
                } else {
                    const nextBtnByText = await page.$('text=下一题');
                    if (nextBtnByText) {
                        await nextBtnByText.click();
                    } else {
                        console.warn(`   第${i}题：找不到"下一题"按钮！尝试继续...`);
                    }
                }
                await page.waitForTimeout(300);
            }

        } catch (err) {
            console.error(`   第${i}题提取失败:`, err.message);
            questions.push({
                index: i,
                error: err.message,
                options: [],
                answerText: '',
                screenshotFile: ''
            });
        }
    }

    // 保存原始数据
    fs.writeFileSync(rawDataFile, JSON.stringify(questions, null, 2), 'utf-8');
    const totalTime = Math.round((Date.now() - startTime) / 1000);
    const successCount = questions.filter(q => !q.error).length;

    console.log(`\n✅ 提取完成！`);
    console.log(`   成功: ${successCount}/${totalQuestions} 题`);
    console.log(`   总耗时: ${totalTime}秒`);
    console.log(`   原始数据: ${rawDataFile}`);
    console.log(`   截图目录: ${screenshotDir}`);

    await browser.close();
    console.log('   浏览器已关闭。');
}

main().catch(err => {
    console.error('脚本致命错误:', err);
    process.exit(1);
});
