import { expect, signIn, test } from "./fixtures"

test("the BM switch translates explore and sign-in, and EN switches back", async ({ page }) => {
    const hydrated = page.waitForResponse((response) => response.url().includes("/api/auth/session"))
    await page.goto("/explore")
    await hydrated

    await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "BM" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Teroka" })).toBeVisible()
    await expect(page.getByText("Video awam daripada setiap ruang kerja, yang terbaharu dahulu.")).toBeVisible()

    await page.goto("/login")
    await expect(page.getByRole("heading", { level: 1, name: "Log masuk" })).toBeVisible()
    await expect(page.getByLabel("E-mel atau nama pengguna")).toBeVisible()
    await expect(page.getByLabel("Kata laluan")).toBeVisible()

    await page.goto("/explore")
    await page.getByRole("group", { name: "Language" }).getByRole("button", { name: "EN" }).click()
    await expect(page.getByRole("heading", { level: 1, name: "Explore" })).toBeVisible()
})

test("signed-in pages render in BM: home, upload, settings, workspace, statistics, folders, trash", async ({ page, probeUser }) => {
    const user = probeUser("USER", "bm")
    await signIn(page, user)

    await page.context().addCookies([{ name: "aevumflow_locale", value: "ms", url: page.url() }])
    await page.evaluate(() => window.localStorage.setItem("aevumflow_locale", "ms"))

    await page.goto("/home")
    await expect(page.getByText("Video yang boleh anda tonton dalam ruang kerja ini.")).toBeVisible()
    await expect(page.getByText("Muat naik video pertama anda")).toBeVisible()

    await page.goto("/upload")
    await expect(page.getByRole("heading", { level: 1, name: "Muat naik video" })).toBeVisible()
    await expect(page.getByRole("radiogroup", { name: "Siapa boleh menonton" })).toBeVisible()
    await expect(page.getByLabel("Tajuk")).toBeVisible()
    await page.getByRole("button", { name: "Muat naik", exact: true }).click()
    await expect(page.getByText("Sila muat naik video.")).toBeVisible()
    await expect(page.getByText("Tajuk mestilah 2 hingga 50 aksara")).toBeVisible()

    await page.goto("/settings")
    await expect(page.getByRole("heading", { level: 1, name: "Tetapan" })).toBeVisible()
    await expect(page.getByRole("button", { name: "Simpan profil" })).toBeVisible()
    await expect(page.getByText("Sesi aktif")).toBeVisible()
    await expect(page.getByText("Semasa", { exact: true })).toBeVisible()

    await page.goto("/workspace")
    await expect(page.getByRole("heading", { level: 1, name: "Tetapan ruang kerja" })).toBeVisible()
    await expect(page).toHaveTitle(/Ruang kerja|Tetapan ruang kerja/)

    await page.goto("/statistics")
    await expect(page.getByRole("heading", { level: 1, name: "Statistik" })).toBeVisible()
    await expect(page.getByRole("link", { name: "Peribadi" })).toBeVisible()

    await page.goto("/folders")
    await expect(page.locator("h1")).not.toHaveText("Folders")

    await page.goto("/trash")
    await expect(page).toHaveTitle(/Sampah/)
})
