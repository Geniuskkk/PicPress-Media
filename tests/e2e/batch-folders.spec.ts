import { darkMode, changeSetting } from './preferences'
import { expect, test, type Page } from '@playwright/test'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import JSZip from 'jszip'

const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4WQAAAAASUVORK5CYII=', 'base64')
let fixture: string
let folder: string

test.beforeEach(async ({ page }) => {
  fixture = await mkdtemp(path.join(tmpdir(), 'picpress-folders-'))
  folder = path.join(fixture, '旅行')
  await mkdir(path.join(folder, '北京', '故宫'), { recursive: true })
  await writeFile(path.join(folder, 'photo.png'), pixel)
  await writeFile(path.join(folder, '北京', 'photo.jpg'), pixel)
  await writeFile(path.join(folder, '北京', '故宫', 'photo.png'), pixel)
  await writeFile(path.join(folder, 'notes.txt'), 'skip this')
  await page.goto('/')
})
test.afterEach(async () => { await rm(fixture, { recursive: true, force: true }) })

async function importFolder(page: Page, directory = folder) {
  await page.locator('input[webkitdirectory]').setInputFiles(directory)
}
async function confirmImport(page: Page, folders = true, remember = false) {
  const dialog = page.getByRole('dialog', { name: '确认导入', exact: true })
  await expect(dialog).toBeVisible()
  await dialog.getByLabel(folders ? '按文件夹展示' : '平铺展示', { exact: true }).check()
  if (remember) await dialog.getByLabel('记住我的选择').check()
  await dialog.getByRole('button', { name: '确认导入' }).click()
  await expect(page).toHaveURL(/#\/batch/)
}
async function zipEntries(page: Page, layout: '全部平铺' | '保留文件夹结构', selected = false) {
  await page.getByRole('button', { name: selected ? '下载选中 ZIP' : '全部下载 ZIP', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '导出 ZIP', exact: true })
  await dialog.getByLabel(layout, { exact: true }).check()
  const downloadPromise = page.waitForEvent('download')
  await dialog.getByRole('button', { name: '导出 ZIP', exact: true }).click()
  const download = await downloadPromise
  const zip = await JSZip.loadAsync(await readFile((await download.path())!))
  return Object.values(zip.files).filter(entry => !entry.dir).map(entry => entry.name).sort()
}
async function mockProcessing(page: Page, failOne = false) {
  let requests = 0
  await page.route('**/api/process', async route => {
    requests++
    await route.fulfill({ status: failOne && requests === 2 ? 500 : 200, contentType: 'image/jpeg', body: pixel })
  })
  await page.getByRole('button', { name: /处理全部/ }).click()
  await expect(page.getByRole('button', { name: '全部下载 ZIP', exact: true })).toBeEnabled()
  return requests
}

test('folder import is atomic; tree, cross-folder selection, and both ZIP layouts preserve every image', async ({ page }) => {
  await importFolder(page)
  await page.screenshot({ path: 'test-results/batch-folders-import.png', animations: 'disabled' })
  await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
  await expect(page).not.toHaveURL(/#\/batch/)
  await importFolder(page)
  await confirmImport(page)
  await expect(page.getByRole('status')).toContainText('已导入 3 张图片，跳过 1 个其他文件')
  await expect(page.locator('img')).toHaveCount(3)
  await page.getByRole('button', { name: '旅行', exact: true }).click()
  await expect(page.locator('img')).toHaveCount(1)
  await page.locator('img').click()
  await page.getByRole('button', { name: '北京', exact: true }).click()
  await expect(page.locator('img')).toHaveCount(1)
  await page.getByRole('button', { name: '全选', exact: true }).click()
  await expect(page.getByText('共 3 张，已选 2 张')).toBeVisible()
  await page.getByRole('combobox', { name: '展示方式' }).selectOption('flat')
  await expect(page.locator('img')).toHaveCount(3)
  expect(await mockProcessing(page)).toBe(3)
  // Changing the next processing format must not relabel existing JPEG results.
  await page.locator('select').filter({ has: page.locator('option[value="avif"]') }).selectOption('png')
  expect(await zipEntries(page, '保留文件夹结构', true)).toEqual(['旅行/photo_picpress.jpg', '旅行/北京/photo_picpress.jpg'])
  expect(await zipEntries(page, '保留文件夹结构')).toEqual(['旅行/photo_picpress.jpg', '旅行/北京/photo_picpress.jpg', '旅行/北京/故宫/photo_picpress.jpg'])
  expect(await zipEntries(page, '全部平铺')).toEqual(['photo_picpress.jpg', 'photo_picpress_2.jpg', 'photo_picpress_3.jpg'])
  await page.getByRole('button', { name: '全部下载 ZIP', exact: true }).click()
  await expect(page.getByRole('dialog').getByLabel('全部平铺', { exact: true })).toBeChecked()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await page.screenshot({ path: 'test-results/batch-folders-flat.png', animations: 'disabled' })
})

test('remembered view survives reload; repeated roots stay separate and prompt can be restored', async ({ page }) => {
  await importFolder(page)
  await confirmImport(page, true, true)
  await importFolder(page)
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page.locator('img')).toHaveCount(6)
  await expect(page.getByRole('button', { name: '旅行_2', exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('combobox', { name: '展示方式' })).toHaveValue('folders')
  await importFolder(page)
  await expect(page.locator('img')).toHaveCount(3)
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await changeSetting(page, () => page.getByRole('switch', { name: '导入文件夹时询问展示方式' }).check())
  await importFolder(page)
  await expect(page.getByRole('dialog', { name: '确认导入' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('img')).toHaveCount(3)
  await darkMode(page)
  await page.screenshot({ path: 'test-results/batch-folders-tree.png', animations: 'disabled' })
})

test('a folder with one image enters batch; failures can be skipped and successful outputs downloaded', async ({ page }) => {
  const single = path.join(fixture, '单图')
  await mkdir(single)
  await writeFile(path.join(single, 'one.png'), pixel)
  await importFolder(page, single)
  await confirmImport(page, false)
  await expect(page.locator('img')).toHaveCount(1)
  await importFolder(page)
  await confirmImport(page, false)
  expect(await mockProcessing(page, true)).toBe(4)
  await page.getByRole('button', { name: '全部下载 ZIP', exact: true }).click()
  await expect(page.getByRole('dialog')).toContainText('导出 3 张，跳过 1 张失败图片')
  await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
  expect((await zipEntries(page, '全部平铺')).length).toBe(3)
})

test('native drop traversal drains directory pages and reports unreadable entries', async ({ page }) => {
  // Synthetic native entry objects exercise pagination and errors that file pickers cannot produce.
  await page.evaluate(() => {
    const file = (name: string) => ({ name, isFile: true, isDirectory: false, file: (resolve: (file: File) => void) => resolve(new File(['image'], name, { type: 'image/png' })) })
    const broken = { name: 'locked', isFile: false, isDirectory: true, createReader: () => ({ readEntries: (_: unknown, reject: (error: Error) => void) => reject(new Error('denied')) }) }
    const root = { name: '分页', isFile: false, isDirectory: true, createReader: () => {
      let page = 0
      return { readEntries: (resolve: (entries: unknown[]) => void) => resolve(page++ === 0 ? Array.from({ length: 100 }, (_, i) => file(`${i}.png`)) : page === 2 ? [file('last.png'), broken] : []) }
    } }
    const transfer = new DataTransfer()
    transfer.items.add(new File(['stub'], '分页'))
    const original = DataTransferItem.prototype.webkitGetAsEntry
    DataTransferItem.prototype.webkitGetAsEntry = () => root as unknown as FileSystemEntry
    document.querySelector('input[accept="image/*"]')!.parentElement!.previousElementSibling!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }))
    DataTransferItem.prototype.webkitGetAsEntry = original
  })
  const dialog = page.getByRole('dialog', { name: '确认导入' })
  await expect(dialog).toContainText('找到 101 张图片')
  await expect(dialog).toContainText('1 项无法读取')
  await dialog.getByRole('button', { name: '确认导入' }).click()
  await expect(page).toHaveURL(/#\/batch/)
  await expect(page.locator('img')).toHaveCount(101)
})

test('scanner cancellation and portable ZIP path conflicts never lose files', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { scanImages, exportPaths, allocateRoots } = await import('/src/features/image/batchFiles.ts')
    const controller = new AbortController()
    const files = Array.from({ length: 200 }, (_, i) => ({ file: new File(['x'], `${i}.png`) }))
    let cancelled = false
    try { await scanImages(files, controller.signal, () => controller.abort()) }
    catch (error) { cancelled = (error as Error).name === 'AbortError' }
    const source = (relativePath: string, id: string) => ({ id, rootId: id, relativePath, file: new File(['x'], relativePath.split('/').at(-1)!), outputFormat: 'jpg' })
    const sources = [source('A/a.png', '1'), source('A/a.jpg', '2'), source('A/a_picpress.jpg/b.png', '3'), source('A/CON.png', '4'), source('A/a:folder/b.png', '5'), source('A/a?folder/b.png', '6')]
    const roots = allocateRoots([source('旅行/a.png', 'new')], [source('旅行/a.png', 'old'), source('旅行_2/a.png', 'old2')])
    return { cancelled, paths: exportPaths(sources, 'folders'), roots: roots.map(source => source.relativePath) }
  })
  expect(result.cancelled).toBe(true)
  expect(result.roots).toEqual(['旅行_3/a.png'])
  expect(result.paths).toEqual(['A/a_picpress_2.jpg', 'A/a_picpress_3.jpg', 'A/a_picpress.jpg/b_picpress.jpg', 'A/_CON_picpress.jpg', 'A/a_folder/b_picpress.jpg', 'A/a_folder_2/b_picpress.jpg'])
})


test('cancelling a pending scan cannot commit late results or disrupt a later import', async ({ page }) => {
  await page.goto('/#/batch')
  await page.evaluate(() => {
    const root = { name: '慢目录', isFile: false, isDirectory: true, createReader: () => ({
      readEntries: (resolve: (entries: unknown[]) => void) => {
        Object.assign(window, { releaseScan: () => resolve([{ name: 'late.png', isFile: true, isDirectory: false,
          file: (done: (file: File) => void) => done(new File(['x'], 'late.png', { type: 'image/png' })) }]) })
      },
    }) }
    const transfer = new DataTransfer()
    transfer.items.add(new File(['stub'], 'slow'))
    const original = DataTransferItem.prototype.webkitGetAsEntry
    DataTransferItem.prototype.webkitGetAsEntry = () => root as unknown as FileSystemEntry
    document.querySelector('input[webkitdirectory]')!.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: transfer }))
    DataTransferItem.prototype.webkitGetAsEntry = original
  })
  await expect(page.getByRole('dialog', { name: '正在读取文件夹' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click()
  await expect(page.locator('img')).toHaveCount(0)
  await page.locator('input[accept="image/*"]').setInputFiles([
    { name: 'new.png', mimeType: 'image/png', buffer: pixel },
    { name: 'new.jpg', mimeType: 'image/jpeg', buffer: pixel },
  ])
  await expect(page.locator('img')).toHaveCount(2)
  await page.evaluate(async () => {
    (window as unknown as { releaseScan: () => void }).releaseScan()
    // Wait for the late traversal promise and its abort handler to settle.
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  await expect(page.getByRole('dialog')).not.toBeVisible()
  await expect(page.locator('img')).toHaveCount(2)
  await expect(page.getByRole('status')).toContainText('已导入 2 张图片')
})
