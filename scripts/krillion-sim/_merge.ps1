param([string]$PayloadFile)
# payload: lines "id`te`ta"  (tab separated); merges into fix-3-src.json then writes lib/krillion-data/fix-3.ts
$src="scripts/krillion-sim/fix-3-src.json"
$d=[ordered]@{}
if(Test-Path $src){ $j=Get-Content $src -Raw | ConvertFrom-Json; foreach($p in $j.PSObject.Properties){ $d[$p.Name]=@{e=[string]$p.Value.e;a=[string]$p.Value.a} } }
foreach($line in (Get-Content $PayloadFile -Encoding utf8)){
  if(-not $line.Trim()){continue}
  $f=$line.Split("#"); $id=$f[0]
  if(-not $d.Contains($id)){$d[$id]=@{e="";a=""}}
  if($f[1].Trim()){ $d[$id].e = (@($d[$id].e,$f[1].Trim()) | ? {$_}) -join "|" }
  if($f.Count -gt 2 -and $f[2].Trim()){ $d[$id].a = (@($d[$id].a,$f[2].Trim()) | ? {$_}) -join "|" }
}
$bad=@()
foreach($id in $d.Keys){
  $seen=@{}; $ee=@();$aa=@()
  foreach($x in $d[$id].e.Split("|")){ if(-not $x){continue}; $k,$n=$x.Split(":"); if($k -notmatch '^[a-z]+( [a-z]+)*$' -or $k.Length -gt 30 -or $n -notmatch '^\d+$'){$bad+="$id extra $x";continue}; if($seen[$k]){continue}; $seen[$k]=1; $ee+=$x }
  $seenA=@{}
  foreach($x in $d[$id].a.Split("|")){ if(-not $x){continue}; $k,$t=$x.Split(">"); if($k -notmatch '^[a-z]+( [a-z]+)*$' -or $t -notmatch '^[a-z]+( [a-z]+)*$' -or $k.Length -gt 30){$bad+="$id alias $x";continue}; if($seenA[$k] -or $seen[$k]){continue}; $seenA[$k]=1; $aa+=$x }
  $d[$id].e=$ee -join "|"; $d[$id].a=$aa -join "|"
}
if($bad){ "BAD:"; $bad; exit 1 }
$utf=New-Object Text.UTF8Encoding $false
[IO.File]::WriteAllText((Join-Path (Get-Location) $src), ($d | ConvertTo-Json -Depth 3), $utf)
$out="// Tambahan jawaban + alias untuk prompt yang sudah ada (hasil simulasi pemain). Format sama dengan part*.ts.`n// Kunci = id prompt; boleh ada di berkas lain juga (digabung). 'extra' tidak boleh berisi jawaban yang sudah ada.`nexport const EXTRA: Record<string, { extra: string; aliases: string }> = {`n"
foreach($id in $d.Keys){ $out+="  `"$id`": {`n    extra: `"$($d[$id].e)`",`n    aliases: `"$($d[$id].a)`",`n  },`n" }
$out+="};`n"
[IO.File]::WriteAllText((Join-Path (Get-Location) "lib/krillion-data/fix-3.ts"), $out, $utf)
foreach($id in $d.Keys){ "$id extras=$(($d[$id].e -split '\|').Count) aliases=$(($d[$id].a -split '\|').Count)" }

