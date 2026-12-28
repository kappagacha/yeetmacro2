// @raw-script
// @tags=favorites,event,weeklies
// Apply equipmentPreset

function applyPreset(teamSlot, opts = {}) {
	//if (!teamSlot) {
	//	const slots = [1, 2, 3, 4, 5, 6, 7, 8, 9];
	//	for (const s of slots) {
	//		if (macroService.FindPattern(patterns.battle.slot[s].selected).IsSuccess) {
	//			teamSlot = s;
	//			break;
	//		}
	//	}
	//}
	
	if (teamSlot === settings.applyPreset.lastApplied.Value) {
		return;
	}
	
	for (let location of ['left', 'top', 'right', 'bottom']) {
		if (!macroService.FindPattern(patterns.battle.teamFormation[location].occupied).IsSuccess) {
			continue;
		}

		if (macroService.FindPattern(patterns.battle.teamFormation[location].remove).IsSuccess) {
			macroService.PollPattern(patterns.battle.teamFormation[location].remove, { DoClick: true, ClickOffset: { X: -100 }, InversePredicatePattern: patterns.battle.teamFormation[location].remove });
		}
		if (macroService.FindPattern(patterns.battle.teamFormation[location].move).IsSuccess) {
			macroService.PollPattern(patterns.battle.teamFormation[location].move, { DoClick: true, ClickOffset: { X: -100 }, InversePredicatePattern: patterns.battle.teamFormation[location].move });
		}

		macroService.PollPattern(patterns.battle.teamFormation[location], { DoClick: true, HoldDurationMs: 1_000, PredicatePattern: patterns.battle.teamFormation.preset });

		applyPresetFromLocation(location, opts);
	}
	
	macroService.IsRunning && (settings.applyPreset.lastApplied.Value = teamSlot);

	if (!teamSlot) {
		setChainOrder();
	}
}

function applyPresetFromLocation(location, opts = {}) {
	const locationToDelimiter = { left: '[<(]', top: '\\*', right: '[>)]', bottom: '=' };
	let delimiter = locationToDelimiter[location];
	const battleTypeToAbbreviation = { defender: 'DEF', striker: 'STR', ranger: 'RAN', mage: 'MAG', 'healer': 'HLR' };
	const unitTitleAndName = macroService.FindText(patterns.battle.teamFormation.unitTitleAndName);
	const battleTypes = ['defender', 'striker', 'ranger', 'mage', 'healer'].map(el => patterns.battle.teamFormation.battleTypes2[el]);
	const battleTypeResult = macroService.PollPattern(battleTypes);
	const battleType = battleTypeResult.Path?.split('.').pop();
	const battleTypeAbbreviation = battleTypeToAbbreviation[battleType];
	let gearSet = "...";
	let primaryStat = ".{3,4}";		// Sometimes HLT is read as HI-T
	if (unitTitleAndName.match(/The.*?Memorizer.*?C[ad]\s*?ren/ism) || unitTitleAndName.match(/Blazing.*?Fighter.*?Kano/ism) ||
		unitTitleAndName.match(/Honorable.*?Knight/ism) || unitTitleAndName.match(/Gnosis.*?Domine.*/ism)) {
		primaryStat = 'DEF';
		delimiter = '#';
	} else if (unitTitleAndName.match(/Self.*?Del/ism) || unitTitleAndName.match(/Ruin.*?T[uoa]m[uoa]m[ao]/ism) ||
		unitTitleAndName.match(/Gnosis.*?Vie[lI][lI][aq].*/ism) || unitTitleAndName.match(/.*?Rush.*/ism)) {
		primaryStat = 'H[LI-]+T';
		delimiter = '#';
	} else if (unitTitleAndName.match(/Self.*?Made.*?Chair/ism) || unitTitleAndName.match(/Back.*?alley.*?Vinci/ism)) {
		primaryStat = 'DEF';
	}

	let strRegex = `\\s?${delimiter}\\s?${battleTypeAbbreviation}\\s?${delimiter}\\s?${gearSet}\\s?${delimiter}\\s?${primaryStat}\\s?`;

	if (unitTitleAndName.match(/Gnosis.*Ne[lI][lI]/ism)) {
		strRegex = '#GN.*NELLA#';
	} else if (unitTitleAndName.match(/Eter.*T[uoa]m[uoa]m[ao]/ism)) {
		strRegex = '#TAMAMOE#';
	}

	if (opts.presetOverride?.[location]) strRegex = opts.presetOverride[location];

	//if (location == 'right') {
	//	throw { delimiter, gearSet, primaryStat, strRegex };
	//}

	const presetRegex = new RegExp(strRegex);
	const currentPreset = macroService.FindText(patterns.battle.teamFormation.preset.current);
	//logger.info(unitTitleAndName.replace(/\n/g, ' '));
	logger.info(`regex: ${strRegex}, currentPreset: ${currentPreset}, unitTitleAndName: ${unitTitleAndName}`);
	if (currentPreset.match(presetRegex)) {
		macroService.PollPattern(patterns.battle.teamFormation.preset.topLeft, { DoClick: true, ClickOffset: { X: -60, Y: 50 }, PredicatePattern: patterns.general.back });
		return;
	}

	macroService.PollPattern(patterns.battle.teamFormation.preset, { DoClick: true, PredicatePattern: patterns.battle.teamFormation.preset.presetList });

	if (currentPreset.toLowerCase() !== 'unused') {
		macroService.SwipePattern(patterns.battle.teamFormation.preset.swipeUp);
		sleep(1_000);
		macroService.SwipePattern(patterns.battle.teamFormation.preset.swipeUp);
		sleep(1_000);
		macroService.SwipePattern(patterns.battle.teamFormation.preset.swipeUp);
		sleep(1_000);
	}

	const presetNameList = [];
	let targetPreset = findTargetPreset(presetRegex, presetNameList);
	let swipeCount = 0;
	while (macroService.IsRunning && !targetPreset) {
		macroService.SwipePattern(patterns.battle.teamFormation.preset.swipeDown);
		sleep(1_000);
		targetPreset = findTargetPreset(presetRegex, presetNameList);
		swipeCount++;

		if (macroService.IsRunning && swipeCount === 7) {
			throw { message: `Could not find preset regex: ${presetRegex}`, strRegex, presetNameList }
		}
	}

	if (!targetPreset) {
		throw { message: `Could not find preset regex: ${presetRegex}`, strRegex, presetNameList }
	}

	macroService.PollPoint(targetPreset.point, { DoClick: true, PredicatePattern: patterns.battle.teamFormation.preset.ok });
	macroService.PollPattern(patterns.battle.teamFormation.preset.ok, { DoClick: true, ClickPattern: patterns.battle.teamFormation.preset.ok2, PredicatePattern: patterns.battle.teamFormation.preset.presetList });

	macroService.PollPattern(patterns.battle.teamFormation.preset.topLeft, { DoClick: true, ClickOffset: { X: -60 }, PredicatePattern: patterns.general.back });
}

function findTargetPreset(presetRegex, presetNameList) {
	const presetCornerResult = macroService.FindPattern(patterns.battle.teamFormation.preset.corner, { Limit: 10 });
	if (!presetCornerResult.IsSuccess) return null;

	const presetNames = presetCornerResult.Points.filter(p => p).map(p => {
		const presetNamePattern = macroService.ClonePattern(patterns.battle.teamFormation.preset.name, { X: p.X + 13, Y: p.Y + 8, OffsetCalcType: 'None', Path: `battle.teamFormation.preset.name_x${p.X}_y${p.Y}` });
		let name;
		for (let i = 0; i < 5 && !name; i++) {
			name = macroService.FindText(presetNamePattern)
		}

		return {
			point: { X: p.X, Y: p.Y },
			name: name
		};
	});
	const targetPreset = presetNames.sort((a, b) => a.point.Y - b.point.Y).find(pn => pn.name.match(presetRegex));
	presetNameList.push(...presetNames);
	return targetPreset;
}