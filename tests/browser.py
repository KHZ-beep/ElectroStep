# SPDX-License-Identifier: GPL-3.0-only
"""Run after build.py --web. Uses installed Chrome; never connects to a tester."""
from pathlib import Path
import json
import math
import os
import tempfile
import xml.etree.ElementTree as ET
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
temp = root / "temp"
temp.mkdir(exist_ok=True)
for key in ("TMP", "TMPDIR", "TEMP"):
    os.environ[key] = str(temp)

with tempfile.TemporaryDirectory(dir=temp) as folder, sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome", downloads_path=folder)
    page = browser.new_page()
    page.set_default_timeout(5000)
    errors, downloads = [], []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("download", lambda d: downloads.append(d))
    page.goto((root / "dist/ElectroStep.html").as_uri())

    def preset(key):
        page.reload()
        page.select_option("#preset", key)
        page.click("#template")

    def check_blocked(change, message):
        preset("liRate")
        page.evaluate(change)
        page.click("#bottomXml")
        assert page.is_visible("#review") and not page.is_visible("#reviewExport")
        assert message in page.inner_text("#issues"), page.inner_text("#issues")
        page.keyboard.press("Escape")

    page.set_viewport_size({"width": 1400, "height": 1100})
    cards = page.locator(".block[data-id]")
    cards.nth(1).click()
    page.click("#copyStep")
    page.click("#beginNode")
    page.keyboard.press("Delete")
    page.click("#pasteStep")
    assert page.evaluate("steps[0].seconds===600 && steps.length===5")
    page.click("#beginNode")
    page.locator("#palette button").first.click()
    assert page.evaluate("steps[0].type==='恒流充电' && steps.length===6")
    page.reload()
    original = page.evaluate("steps.map(s=>s.id)")
    cards.nth(1).drag_to(page.locator("#beginNode"))
    assert page.evaluate("steps[0].id") == original[1]
    cards.first.drag_to(cards.nth(2), target_position={"x": 35, "y": 68})
    assert page.evaluate("steps[2].id") == original[1]
    page.fill("#stepPosition", "2")
    page.press("#stepPosition", "Enter")
    assert page.evaluate("steps.map(s=>s.id)") == original
    page.set_viewport_size({"width": 1280, "height": 720})
    preset("cycle")
    page.click("#beginNode")
    page.locator("#palette button").nth(4).click()
    assert page.evaluate("steps.at(-2).start === 2")
    page.fill("#stepPosition", "3")
    page.click(".step-order button")
    assert page.evaluate("steps.at(-2).start === 1")
    cards.first.click()
    page.fill("#stepPosition", page.evaluate("String(steps.length-1)"))
    page.click(".step-order button")
    assert page.evaluate("steps.at(-2).type === '循环' && steps.at(-2).start === 1")
    assert "循环起点" in page.inner_text("#status")

    for key in ("cycle", "rates", "lili", "licu", "liRate", "ccd", "float"):
        preset(key)
        page.click("#quickXml")
        assert page.is_visible("#reviewExport"), page.inner_text("#issues")
        assert page.is_disabled("#reviewExport")
        page.click("#reviewCancel")
    for missing, reason in [("seconds", "时间截止"), ("cutoff", "截止电流")]:
        preset("cycle")
        page.evaluate("k=>{steps[0][k]=''}", missing)
        page.click("#quickXml")
        assert not page.is_visible("#reviewExport") and reason in page.inner_text("#issues")
        page.click("#reviewCancel")
    page.evaluate("""() => {
        steps = [blank('恒流充电',{unit:'mA',value:1.712,voltage:4.3}),
                 blank('恒压充电',{unit:'mA',voltage:4.3,cutoff:0.02,combinedSeconds:900}),
                 blank('结束')]; render();
    }""")
    page.click("#quickXml")
    assert page.is_visible("#reviewExport"), page.inner_text("#issues")
    page.click("#reviewCancel")
    merged = ET.fromstring(page.evaluate("buildStepsXML().xml")).find(".//Step1")
    assert merged.get("Step_Type") == "7"
    assert [x.get("Value") for x in merged.find("Limit/Main")] == ["1.712","43000","900000","0.02"]
    page.evaluate("selectNode(steps[1].id)")
    assert page.evaluate("steps[1].cutoffUnit") == "mA"
    page.fill('#initialFields [data-key="capacity"]', "200")
    page.fill('#initialFields [data-key="mass"]', "2.14")
    page.click('#rows [data-cut-rate="0.02"]')
    def stop_current():
        step = ET.fromstring(page.evaluate("buildStepsXML().xml")).find(".//Step1")
        return float(step.find("Limit/Main/Stop_Curr").get("Value"))
    assert math.isclose(stop_current(), 0.00856)
    page.click('#rows [data-cut-rate="0.05"]')
    assert math.isclose(stop_current(), 0.0214)
    page.fill('#initialFields [data-key="mass"]', "2")
    assert math.isclose(stop_current(), 0.02)
    for key, rest, span in [("cycle", "600", 5), ("rates", "0", 3)]:
        preset(key)
        assert not page.is_checked("#fullCellActivation")
        page.check("#fullCellActivation")
        page.fill('#config [data-key="rest"]', rest)
        page.fill('#config [data-key="cycles"]', "7")
        page.select_option("#chargeMode", "cccv")
        page.click("#template")
        page.click("#quickXml")
        assert page.is_visible("#reviewExport"), page.inner_text("#issues")
        assert "活化" in page.inner_text("#previewRows")
        page.click("#reviewCancel")
        sequence = ET.fromstring(page.evaluate("buildStepsXML().xml")).find(".//Step_Info")
        assert [el.get("Step_Type") for el in sequence[:span] if el.get("Step_Type") != "4"] == ["1", "2", "5"]
        for el in sequence[:span-1]:
            if el.get("Step_Type") != "4":
                assert math.isclose(float(el.find("Limit/Main/Curr").get("Value")), 0.068)
                assert el.find("Limit/Main/Stop_Volt") is not None
                assert el.find("Limit/Main/Time") is None and el.find(".//Stop_Curr") is None
        loops = [el.find("Limit/Other") for el in sequence if el.get("Step_Type") == "5"]
        assert [int(el.find("Cycle_Count").get("Value")) for el in loops] == [2] + [7] * (len(loops)-1)
        assert [int(el.find("Start_Step").get("Value")) for el in loops] == [1+i*span for i in range(len(loops))]
        assert sequence[span].get("Step_Type") == "7"
        page.uncheck("#fullCellActivation")
        page.click("#template")
        assert not page.evaluate("steps.some(s=>s.activation)")
    preset("float")
    assert not page.locator("#fullCellActivation").count()
    assert page.input_value('#config [data-key="floatCut"]') == "0.02"
    preset("rates")
    page.fill("#globalRecord", "3")
    page.fill('#config [data-key="rates"]', "0.1,0.5,1,2,0.1")
    assert page.input_value("#chargeMode") == "cc"
    assert not page.locator('#config [data-key="limit"]').count()
    page.click("#template")
    def protocol():
        page.click("#quickXml")
        assert page.is_visible("#reviewExport"), page.inner_text("#issues")
        page.click("#reviewCancel")
        root_xml = ET.fromstring(page.evaluate("buildStepsXML().xml"))
        assert root_xml.find(".//Whole_Prt/Record/Main/Time").get("Value") == "3000"
        result = []
        for step in root_xml.find(".//Step_Info"):
            code = step.get("Step_Type")
            if code in ("1", "2", "7"):
                assert step.find("Record/Main/Time").get("Value") == "3000"
                result.append((code, step.find("Limit/Main")))
        return result

    cc = protocol()
    assert [code for code, _ in cc] == ["1", "2"] * 5
    assert all([x.tag for x in lim] == ["Curr", "Stop_Volt"] for _, lim in cc)
    page.select_option("#chargeMode", "cccv")
    assert page.input_value('#config [data-key="cut"]') == "0.05"
    page.click('#config [data-cut-rate="0.02"]')
    assert page.locator("#rateLimits input").evaluate_all(
        "inputs => inputs.map(el => Number(el.value))"
    ) == [36000, 7200, 3600, 1800]
    page.fill('#rateLimits [data-rate="0.5"]', "9900")
    page.click("#template")
    cv = protocol()
    assert [code for code, _ in cv] == ["7", "2"] * 5
    assert [int(lim.find("Time").get("Value")) for _, lim in cv[::2]] == [
        36000000, 9900000, 3600000, 1800000, 36000000
    ]
    for _, lim in cv[::2]:
        assert [x.tag for x in lim] == ["Curr", "Volt", "Time", "Stop_Curr"]
        assert math.isclose(float(lim.find("Stop_Curr").get("Value")), 0.0068)
    for _, lim in cv[1::2]:
        assert [x.tag for x in lim] == ["Curr", "Stop_Volt"]
    page.select_option("#chargeMode", "cc")
    page.click("#template")
    assert all(lim.find("Time") is None for _, lim in protocol())
    preset("cycle")
    assert page.locator(".loop-frame").count() == 0
    preset("liRate")
    badges = page.locator(".loop-badge")
    assert badges.all_text_contents() == ["循环 " + c for c in "ABCDE"]
    def drag_endpoint(selector, index):
        targets = page.locator(".block[data-id]")
        handle = page.locator(selector).first
        handle.scroll_into_view_if_needed()
        start = handle.bounding_box()
        end = targets.nth(index).bounding_box()
        assert start["x"] > end["x"] + end["width"]
        page.mouse.move(start["x"] + start["width"]/2, start["y"] + start["height"]/2)
        page.mouse.down()
        page.mouse.move(end["x"] + end["width"] - 15, end["y"] + 41, steps=8)
        page.mouse.up()

    drag_endpoint(".handle:not(.tail-handle)", 1)
    assert page.locator(".loop-frame").first.evaluate("el=>el.offsetTop") == 198
    drag_endpoint(".tail-handle", 2)
    assert page.locator(".loop-frame").first.evaluate("el=>el.offsetHeight") == 326
    badges.first.click()
    assert page.evaluate("selectedIds.size") == 3
    page.click("#copyStep")
    page.click("#pasteStep")
    assert badges.count() == 6
    assert page.evaluate("steps[6].targetId===steps[4].id")
    page.click("#deleteSelected")
    assert badges.all_text_contents() == ["循环 " + c for c in "ABCDE"]
    assert page.evaluate("loopLetter(27)") == "AA"
    check_blocked("steps[0].seconds=18000", "36000")
    check_blocked("settings.maxI=0.01", "量程")
    check_blocked("settings.protection.current_max_mA=2", "不能写入")
    check_blocked("settings.protection.voltage_max_V=4;steps[0].protection={voltage_max_V:5}", "宽于全局")
    check_blocked("settings.record=0.0001", "全局记录间隔")
    preset("cycle")
    page.fill("#globalRecord", "2.5")
    page.locator(".block[data-id]").first.click()
    page.fill("#stepRecord", "0.5")
    mixed = page.evaluate("buildStepsXML().xml")
    original = ET.fromstring(mixed)
    assert original.find(".//Whole_Prt/Record/Main/Time").get("Value") == "2500"
    assert original.find(".//Step1/Record/Main/Time").get("Value") == "500"
    page.evaluate("x => readStepsXML(x, 'mixed.xml')", mixed)
    page.fill("#globalRecord", "1.25")
    assert "1 步单独设置" in page.inner_text("#recordSummary")
    page.click("#quickXml")
    assert page.locator("#previewRows tr:first-child td").nth(4).inner_text() == "0.5"
    assert page.locator("#previewRows tr:nth-child(2) td").nth(4).inner_text() == "1.25"
    page.click("#reviewCancel")
    page.once("dialog", lambda dialog: dialog.accept())
    page.click("#applyRecord")
    unified = ET.fromstring(page.evaluate("buildStepsXML().xml"))
    for step in unified.find(".//Step_Info"):
        if step.get("Step_Type") in ("5", "6"):
            assert step.find("Record") is None
        else:
            assert step.find("Record/Main/Time").get("Value") == "1250"
        old = original.find(".//" + step.tag)
        assert ET.tostring(step.find("Limit")) == ET.tostring(old.find("Limit")) if old.find("Limit") is not None else step.find("Limit") is None
    assert not downloads
    preset("liRate")
    page.select_option("#geometry", "diameter")
    page.fill("#electrodeSize", "10")
    page.evaluate("settings.protection={voltage_max_V:5,voltage_min_V:-5}")
    page.click("#quickXml")
    page.check("#acceptRisk")
    with page.expect_download() as result:
        page.click("#reviewExport")
    path = result.value.path()
    xml = ET.fromstring(path.read_text("ascii"))
    first = xml.find(".//Step1")
    assert math.isclose(float(first.find("Limit/Main/Curr").get("Value")), math.pi / 40)
    assert first.find("Limit/Main/Time").get("Value") == "36000000"
    assert first.find("Protect/Main/Volt/Lower").get("Value") == "-50000"
    page.evaluate("x=>readStepsXML(x,'test.xml')", path.read_text("ascii"))
    page.evaluate("settings.protection.voltage_max_V=4.5")
    reread = ET.fromstring(page.evaluate("buildStepsXML().xml"))
    assert reread.find(".//Step1/Protect/Main/Volt/Upper").get("Value") == "45000"
    page.set_input_files("#file", str(root / "examples/rest.json"))
    page.wait_for_function("steps.length===2 && steps[0].seconds===60")
    page.click("#saveMain")
    page.check("#acceptRisk")
    with page.expect_download() as result:
        page.click("#reviewExport")
    assert json.loads(result.value.path().read_text("utf8"))["steps"][0]["seconds"] == 60
    assert len(downloads) == 2 and not errors, errors
    browser.close()
    print("Passed: presets, blocked exports, cancellation, physical units, XML, protection, JSON")
