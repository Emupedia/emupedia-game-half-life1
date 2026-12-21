// What a one-time measurement of this folder shares: waiting until the computer is quiet, and saying what the computer is (for the line of a log).
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { sleep } from './shell/tools/lib/chrome.mjs';

/** The share of the computer that was busy over a window of 6 seconds; waits until it is at most `limit` for at most `give` seconds. */
export async function waitQuiet(limit, give) {
	const read = () => os.cpus().reduce((a, c) => [a[0] + Object.values(c.times).reduce((x, y) => x + y, 0), a[1] + c.times.idle], [0, 0]);
	let busy = 100;
	for (const end = Date.now() + give * 1000; Date.now() < end;) {
		const a = read();
		await sleep(6000);
		const b = read();
		busy = 100 * (1 - (b[1] - a[1]) / (b[0] - a[0]));
		if (busy <= limit) break;
	}
	return busy;
}

/** What the computer is, for the line of the log (Windows only; nothing where PowerShell is not there). */
export function facts() {
	if (process.platform !== 'win32' || process.argv.includes('--no-facts')) return null;
	const script = `
$o = [ordered]@{}
$v = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'
$o.windows = "$($v.DisplayVersion) build $($v.CurrentBuild).$($v.UBR)"
$o.updates = @(Get-HotFix | Sort-Object InstalledOn -Descending | Select-Object -First 6 | ForEach-Object { "$($_.HotFixID) $($_.InstalledOn.ToString('yyyy-MM-dd'))" })
$o.power = ((powercfg /getactivescheme) -replace '^.*\\((.*)\\).*$', '$1')
$o.video = @(Get-CimInstance Win32_VideoController | ForEach-Object { "$($_.Name) $($_.DriverVersion) $($_.DriverDate.ToString('yyyy-MM-dd'))" })
$dg = Get-CimInstance -ClassName Win32_DeviceGuard -Namespace root\\Microsoft\\Windows\\DeviceGuard -ErrorAction SilentlyContinue
$o.virtualizationBasedSecurity = $dg.VirtualizationBasedSecurityStatus
$o.hypervisor = (Get-CimInstance Win32_ComputerSystem).HypervisorPresent
$o.gamingServices = (Get-ChildItem 'C:\\Program Files\\WindowsApps' -Directory -ErrorAction SilentlyContinue | Where-Object Name -like 'Microsoft.GamingServices_*_x64*' | Select-Object -First 1).Name
$mp = Get-MpComputerStatus -ErrorAction SilentlyContinue
$o.defender = if ($mp) { "platform $($mp.AMProductVersion), real-time $($mp.RealTimeProtectionEnabled)" } else { $null }
$o | ConvertTo-Json -Compress -Depth 4`;
	try { return JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8', timeout: 60000 })); } catch { return null; }
}
