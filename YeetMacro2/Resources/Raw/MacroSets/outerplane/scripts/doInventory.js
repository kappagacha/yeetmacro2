// @raw-script
// @tags=inventory

function doInventory(type = '') {
	if (!type) type = settings.doInventory.type.Value;

	switch (type) {
		case 'lock':
			return lockInventory();
		case 'sell':
			return sellInventory();
		case 'getItemStats':
			return getItemStats();
		case 'getSingularityStats':
			return getSingularityStats({ changeGearMode: settings.doInventory.getSingularityStats.changeGearMode.Value });
		case 'processSingularityGear':
			return processSingularityGear();
		case 'unequipSingularityGear':
			return unequipSingularityGear();
		case 'equipSingularityGear':
			return equipSingularityGear();
		case 'saveGearSet':
			return saveGearSet(settings.doInventory.saveGearSet.fromLocation.Value, settings.doInventory.saveGearSet.setType.Value);
		case 'auto':
			const pollResult = macroService.PollPattern([patterns.titles.inventory, patterns.battle.owned.filter, patterns.battle.owned.filter.enabled]);
			if (pollResult.Path === 'titles.inventory') {
				return unequipSingularityGear();
			} else if (pollResult.Path === 'battle.owned.filter' || pollResult.Path === 'battle.owned.filter.enabled') {
				return equipSingularityGear();
			}
			throw { message: 'doInventory: Could not infer intended script.'}
	}
}

function saveGearSet(fromLocation, setType) {
	settings.doInventory.singularity.savedGear[setType].Value = settings.doInventory.singularity.savedGear.location[fromLocation].Value;
}

function processSingularityGear() {
	globalThis.lastFilterGearSets = undefined;
	const gearTypes = ['weapon', 'accessory', 'helmet', 'chestArmor', 'gloves', 'boots'];
	for (let gearType of gearTypes) {
		if (!settings.doInventory.processSingularityGear[gearType].Value) continue;

		const statsForGearType = [];

		// go to gearType
		macroService.PollPattern(patterns.inventory.filter[gearType], { DoClick: true, PredicatePattern: patterns.inventory.filter[gearType].selected });

		// apply filter
		if (['weapon', 'accessory'].includes(gearType)) applyFilterGearSets({ showSingularityGearOnly: true });
		else applyFilterGearSets({ showSingularityGearOnly: true, sets: ['counterattack', 'lifesteal', 'penetration', 'criticalStrike', 'defense', 'patience', 'speed'] });

		const gearResult = macroService.FindPattern(patterns.inventory.item.corner.singularity, { Limit: 50 });
		const sortedGearPoints = gearResult.Points.sort((a, b) => {
			const yDiff = a.Y - b.Y;	// sort by Y then X
			return Math.abs(yDiff) > 3 ? yDiff : a.X - b.X;
		});

		// process first selected item
		statsForGearType.push(getSingularityStats({ gearType }));

		// for each gear found, gather the stats
		for (let p of sortedGearPoints) {
			const targetSelectedPattern = macroService.ClonePattern(patterns.inventory.selected, { OffsetCalcType: 'None', CenterX: p.X - 75, CenterY: p.Y, Width: 50, Height: 50, PathSuffix: `_${p.X}x${p.Y}y` });
			macroService.PollPoint(p, { DoClick: true, PredicatePattern: targetSelectedPattern });
			sleep(200);
			const singularityStats = getSingularityStats({ gearType });
			statsForGearType.push(singularityStats);
		}

		// store stats in a setting for each gearType
		settings.doInventory.singularity.savedGear.pool[gearType].Value = JSON.stringify(statsForGearType, null, 2);

		logger.info(`Processed ${statsForGearType.length} gear of type ${gearType}`);
	}
}

function equipSingularityGear() {
	globalThis.lastFilterGearSets = undefined;
	const isCustomTeam = settings.doInventory.singularity.isCustomTeam.IsEnabled;
	const bossType = settings.doInventory.singularity.bossType.Value === 'auto' ? detectBossType() : settings.doInventory.singularity.bossType.Value;
	const singularityWeapons = JSON.parse(settings.doInventory.singularity.savedGear.pool.weapon.Value);
	const singularityAccessories = JSON.parse(settings.doInventory.singularity.savedGear.pool.accessory.Value);
	const singularityHelmet = JSON.parse(settings.doInventory.singularity.savedGear.pool.helmet.Value);
	const singularityChestArmor = JSON.parse(settings.doInventory.singularity.savedGear.pool.chestArmor.Value);
	const singularityGloves = JSON.parse(settings.doInventory.singularity.savedGear.pool.gloves.Value);
	const singularityBoots = JSON.parse(settings.doInventory.singularity.savedGear.pool.boots.Value);
	const singularityArmor = {
		helmet: singularityHelmet,
		chestArmor: singularityChestArmor,
		gloves: singularityGloves,
		boots: singularityBoots
	};
	const customTeam = {
		damageStat: settings.doInventory.singularity.isCustomTeam.damageStat.Value,
		left: {
			focusStat: settings.doInventory.singularity.isCustomTeam.left.focusStat.Value,
			armorSet: settings.doInventory.singularity.isCustomTeam.left.armorSet.Value,
			armorSet2: settings.doInventory.singularity.isCustomTeam.left.armorSet2.Value
		},
		top: {
			focusStat: settings.doInventory.singularity.isCustomTeam.top.focusStat.Value,
			armorSet: settings.doInventory.singularity.isCustomTeam.top.armorSet.Value,
			armorSet2: settings.doInventory.singularity.isCustomTeam.top.armorSet2.Value
		},
		right: {
			focusStat: settings.doInventory.singularity.isCustomTeam.right.focusStat.Value,
			armorSet: settings.doInventory.singularity.isCustomTeam.right.armorSet.Value,
			armorSet2: settings.doInventory.singularity.isCustomTeam.right.armorSet2.Value
		},
		bottom: {
			focusStat: settings.doInventory.singularity.isCustomTeam.bottom.focusStat.Value,
			armorSet: settings.doInventory.singularity.isCustomTeam.bottom.armorSet.Value,
			armorSet2: settings.doInventory.singularity.isCustomTeam.bottom.armorSet2.Value
		},
	};
	const waterTeam = {
		damageStat: 'attack',
		left: { name: 'primine', focusStat: 'health', armorSet: 'speed' },	// need to support just using preset
		top: { name: 'summerRegina', focusStat: 'attack', armorSet: 'lifesteal' },
		right: { name: 'aisla', focusStat: 'defense', armorSet: 'defense' },
		bottom: { name: 'tamara', focusStat: 'attack', armorSet: 'lifesteal' },
	};

	// gustav fire team primine, santa sweatheart luna, skadi, liselotte
	// light team monad eva, demiurge lambda, anarky, mystic sage ame
	// monad eva + anarky + damage dealers => good generic combo

	const bossTypeToTeam = {
		//earth: fireTeam,
		//water: earthTeam,
		fire: waterTeam,
		//light: darkTeam,
		//dark: lightTeam
	};
	const team = isCustomTeam ? customTeam : bossTypeToTeam[bossType];
	const locationToTalismanStat = {
		left: 'dmgReduction',
		top: team.damageStat,
		right: 'critDmg',
		bottom: 'dmgIncrease',
	};
	Object.values(team).forEach(x => x.element = bossType);

	const battleTypeToCount = { defender: 0, striker: 0, ranger: 0, mage: 0, healer: 0 };
	const battleTypeToChaosGearPreset = { defender: 'CG DEF', striker: 'CG STR', ranger: 'CG RAN', mage: 'CG MAG', healer: 'CG HLR' };
	if (!isCustomTeam) applyTeamConfiguration(team, { skipApplyPreset: true, skipSetChainOrder: true });
	for (let [location, config] of Object.entries(team)) {
		if (location === 'damageStat') continue;
		logger.info(`equipSingularityGear[${location}]: start`);
		let resolvedGear = {};

		macroService.PollPattern(patterns.battle.teamFormation[location], { DoClick: true, HoldDurationMs: 1_000, PredicatePattern: patterns.battle.teamFormation.preset });

		const battleTypes = ['defender', 'striker', 'ranger', 'mage', 'healer'].map(el => patterns.battle.teamFormation.battleTypes2[el]);
		const battleTypeResult = macroService.PollPattern(battleTypes);
		const battleType = battleTypeResult.Path?.split('.').pop();
		config.battleType = battleType;
		if (config.focusStat === 'auto') {
			config.focusStat = detectFocusStat(battleType);
		}

		if (isCustomTeam && !settings.doInventory.singularity.isCustomTeam[location].IsEnabled) {
			if (battleType === 'healer' && battleTypeToCount[battleType] < 1) {
				resolvedGear = JSON.parse(settings.doInventory.singularity.savedGear.healer.Value);
				battleTypeToCount[battleType]++;
			} else if (battleType === 'defender' && battleTypeToCount[battleType] < 1) {
				resolvedGear = JSON.parse(settings.doInventory.singularity.savedGear.defender.Value);
				battleTypeToCount[battleType]++;
			} else {
				resolvedGear = JSON.parse(settings.doInventory.singularity.savedGear.location[location].Value);
			}

			removeGearFromPool(resolvedGear, singularityWeapons, singularityAccessories, singularityArmor);

			macroService.PollPattern(patterns.battle.teamFormation.preset.topLeft, { DoClick: true, ClickOffset: { X: -60 }, PredicatePattern: patterns.general.back });

			continue;
		}

		if (battleType === 'healer' && battleTypeToCount[battleType] < 1 && !settings.doInventory.singularity.isCustomTeam[location].skipAutoPreset.Value) {
			logger.info(`equipSingularityGear[${location}]: apply healer preset`);
			applyPresetFromLocation(location, { presetOverride: { [location]: '\\s?[<(]\\s?HLR\\s?[<(]\\s?...\\s?[<(]\\s?.{3,4}\\s?' } });
			resolvedGear = JSON.parse(settings.doInventory.singularity.savedGear.healer.Value);
			removeGearFromPool(resolvedGear, singularityWeapons, singularityAccessories, singularityArmor);
			battleTypeToCount[battleType]++;
			continue;
		}

		if (battleType === 'defender' && battleTypeToCount[battleType] < 1 && !settings.doInventory.singularity.isCustomTeam[location].skipAutoPreset.Value) {
			logger.info(`equipSingularityGear[${location}]: apply defender preset`);
			applyPresetFromLocation(location, { presetOverride: { [location]: '\\s?[>)]\\s?DEF\\s?[>)]\\s?...\\s?[>)]\\s?DEF\\s?' } });
			resolvedGear = JSON.parse(settings.doInventory.singularity.savedGear.defender.Value);
			removeGearFromPool(resolvedGear, singularityWeapons, singularityAccessories, singularityArmor);
			battleTypeToCount[battleType]++;
			continue;
		}

		if (battleTypeToCount[battleType] < 1) {
			logger.info(`equipSingularityGear[${location}]: apply chaos gear preset`);
			const chaosGearPreset = battleTypeToChaosGearPreset[battleType];
			applyPresetFromLocation(location, { presetOverride: { [location]: chaosGearPreset } });
			macroService.PollPattern(patterns.battle.teamFormation[location], { DoClick: true, HoldDurationMs: 1_000, PredicatePattern: patterns.battle.teamFormation.preset });
		}

		macroService.PollPattern(patterns.battle.manageHeroes, { DoClick: true, PredicatePattern: patterns.inventory.hero.gear });
		macroService.PollPattern(patterns.inventory.hero.gear, { DoClick: true, PredicatePattern: patterns.inventory.hero.gear.changeGear });

		// weapon
		logger.info(`equipSingularityGear[${location}]: equipping weapon`);
		const weaponIdx = findBestWeapon(singularityWeapons, { battleType: config.battleType, focusStat: config.focusStat, element: config.element });
		resolvedGear.weapon = singularityWeapons[weaponIdx];
		equipWeapon(resolvedGear.weapon);
		logger.info(`equipSingularityGear[${location}]]: weapon equipped`);

		// accessory
		logger.info(`equipSingularityGear[${location}]: equipping accessory`);
		const accessoryIdx = findBestAccessory(singularityAccessories, { battleType: config.battleType, focusStat: config.focusStat, element: config.element });
		const accessory = singularityAccessories[accessoryIdx];
		resolvedGear.accessory = accessory;
		equipAccessory(resolvedGear.accessory);
		logger.info(`equipSingularityGear[${location}]: accessory equipped`);

		// talisman
		logger.info(`equipSingularityGear[${location}]: equipping talisman`);
		const talismanStat = locationToTalismanStat[location];
		equipTalisman(talismanStat);
		logger.info(`equipSingularityGear[${location}]: talisman equipped`);

		// armor
		logger.info(`equipSingularityGear[${location}]]: equipping armor set`);
		const gearCombo = findOptimalArmorCombination(singularityArmor, config);
		resolvedGear.armor = gearCombo;
		equipGearCombo(gearCombo);
		logger.info(`equipSingularityGear[${location}]]: armor set equipped`);

		logger.info(`equipSingularityGear[${location}]]: removing equipped gear from pool`);
		removeGearFromPool(resolvedGear, singularityWeapons, singularityAccessories, singularityArmor);

		logger.info(`equipSingularityGear[${location}]]: saving equipped gear`);
		settings.doInventory.singularity.savedGear.location[location].Value = JSON.stringify(resolvedGear, null, 2);

		macroService.PollPattern(patterns.general.back, { DoClick: true, PrimaryClickInversePredicatePattern: patterns.titles.teamsSetup, PredicatePattern: patterns.titles.teamsSetup });

		battleTypeToCount[battleTypes]++;
	}
}

function detectFocusStat(battleType) {
	const unitTitleAndName = macroService.FindText(patterns.battle.teamFormation.unitTitleAndName);
	if (unitTitleAndName.match(/The.*?Memorizer.*?C[ad]\s*?ren/ism) || unitTitleAndName.match(/Blazing.*?Fighter.*?Kano/ism) ||
		unitTitleAndName.match(/Honorable.*?Knight/ism) || unitTitleAndName.match(/Gnosis.*?Domine.*/ism)) {
		return 'defense';
	} else if (unitTitleAndName.match(/Self.*?Del/ism) || unitTitleAndName.match(/Ruin.*?T[uoa]m[uoa]m[ao]/ism) ||
		unitTitleAndName.match(/Gnosis.*?Vie[lI][lI][aq].*/ism) || unitTitleAndName.match(/.*?Rush.*/ism)) {
		return 'health';
	} else if (unitTitleAndName.match(/Self.*?Made.*?Chair/ism) || unitTitleAndName.match(/Back.*?alley.*?Vinci/ism)) {
		return 'defense';
	}

	if (battleType === 'defender' || battleType === 'healer') return 'health';

	return 'attack';
}

function detectBossType() {
	// TODO: need earth element condition pattern
	const elements = ['earth', 'water', 'fire', 'light', 'dark'];
	const elementToBossType = {
		earth: 'water',
		water: 'fire',
		fire: 'earth',
		light: 'dark',
		dark: 'light'
	};
	const conditionPatterns = elements.map(e => macroService.ClonePattern(patterns.battle.elements[e], { PathSuffix: '_condition', BoundsPattern: patterns.battle.elementBounds.condition }));
	const conditionElementResult = macroService.FindPattern(conditionPatterns);
	if (conditionElementResult.IsSuccess) {
		const conditionElement = conditionElementResult.Path.split(/[._]/).at(-2);
		return elementToBossType[conditionElement];
	}
	const elementToCount = { earth: 0, water: 0, fire: 0, light: 0, dark: 0 };
	for (const location of ['left', 'top', 'right', 'bottom']) {
		const locationElementPatterns = elements.map(e => macroService.ClonePattern(patterns.battle.elements[e], { PathSuffix: `_element_${location}`, BoundsPattern: patterns.battle.elementBounds[location] }));
		const locationElementResult = macroService.PollPattern(locationElementPatterns);
		const element = locationElementResult.Path.split(/[._]/).at(-3);
		elementToCount[element]++;
	}
	const entries = Object.entries(elementToCount);
	const maxCount = Math.max(...entries.map(([, count]) => count));
	const elementsWithMaxCount = entries
		.filter(([, count]) => count === maxCount)
		.map(([element]) => element);

	if (elementsWithMaxCount.length > 1) throw { message: "Could not infer boss type because there are 2 of each existing element", elementToCount };


	return elementToBossType[elementsWithMaxCount[0]];
}

function equipWeapon(targetWeapon) {
	macroService.PollPattern(patterns.inventory.hero.gear.weapon, { DoClick: true, ClickPattern: patterns.inventory.hero.gear.unequip, PredicatePattern: patterns.inventory.changeGear });

	applyFilterGearSets({ showSingularityGearOnly: true, primaryStat: [targetWeapon.focusStat] });
	equipGear(targetWeapon);

	// go back to hero screen
	macroService.PollPattern(patterns.inventory.changeGear.equip, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.unequip });
	macroService.PollPattern(patterns.general.back, { DoClick: true, PrimaryClickInversePredicatePattern: patterns.inventory.hero.gear.changeGear, PredicatePattern: patterns.inventory.hero.gear.changeGear });
}

function equipAccessory(targetAccessory) {
	macroService.PollPattern(patterns.inventory.hero.gear.accessory, { DoClick: true, ClickPattern: patterns.inventory.hero.gear.unequip, PredicatePattern: patterns.inventory.changeGear });

	applyFilterGearSets({ showSingularityGearOnly: true });
	equipGear(targetAccessory);

	// go back to hero screen
	macroService.PollPattern(patterns.inventory.changeGear.equip, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.unequip });
	macroService.PollPattern(patterns.general.back, { DoClick: true, PrimaryClickInversePredicatePattern: patterns.inventory.hero.gear.changeGear, PredicatePattern: patterns.inventory.hero.gear.changeGear });
}

function equipGear(targetGear) {
	logger.info('equipGear: start');
	logger.info('equipGear: selecting top gear');
	let selectedGearResult = macroService.FindPattern(patterns.inventory.changeGear.corner, { Limit: 4 });
	const minYPoint = selectedGearResult.Points.reduce((minYPoint, p) => (minYPoint = minYPoint.Y <= p.Y ? minYPoint : p));
	macroService.PollPoint(minYPoint, { PredicatePattern: patterns.inventory.changeGear.selected });

	logger.info('equipGear: calculate if equipped');
	selectedGearResult = macroService.PollPattern(patterns.inventory.changeGear.selected);
	let equippedPattern = macroService.ClonePattern(patterns.inventory.item.equipped, {
		OffsetCalcType: 'None',
		CenterX: selectedGearResult.Point.X,
		CenterY: selectedGearResult.Point.Y - 110,
		Width: 50,
		Height: 50,
		PathSuffix: `_${selectedGearResult.Point.X}x${selectedGearResult.Point.Y}y`
	});
	let equippedResult = macroService.FindPattern(equippedPattern);

	let selectedGear = equippedResult.IsSuccess ? {} : getSingularityStats({ changeGearMode: true, gearType: targetGear.gearType });
	let targetPoint = { Y: 0 };

	const matchesTarget = (g) =>
		g.focusStat === targetGear.focusStat && g.element === targetGear.element &&
		g.armorSet == targetGear.armorSet && g.gearType === targetGear.gearType;

	const doEquip = () => {
		logger.info('equipGear: equipping');
		const equippedResult = macroService.PollPattern([patterns.inventory.changeGear.equip, patterns.inventory.changeGear.change]);

		if (equippedResult.Path === 'inventory.changeGear.equip') {
			macroService.PollPattern(patterns.inventory.changeGear.equip, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.unequip });
		} else {
			macroService.PollPattern(patterns.inventory.changeGear.change, { DoClick: true, InversePredicatePattern: patterns.inventory.changeGear.change });
		}
	};

	if (!equippedResult.IsSuccess && matchesTarget(selectedGear)) {
		doEquip();
		return;
	}

	let searching = true;
	let shouldContinueScroll = true;

	while (macroService.IsRunning && shouldContinueScroll && targetPoint.Y < 800) {
		while (macroService.IsRunning && searching) {
			const result = macroService.PollPattern(patterns.inventory.changeGear.selected);
			targetPoint = { X: result.Point.X, Y: result.Point.Y + 175 };
			const selectedPattern = macroService.ClonePattern(patterns.inventory.changeGear.selected, {
				OffsetCalcType: 'None',
				CenterX: targetPoint.X,
				CenterY: targetPoint.Y + 35,
				Width: 50,
				Height: 50,
				PathSuffix: `_${targetPoint.X}x${targetPoint.Y}y`
			});
			logger.info('equipGear: tapping next gear');
			macroService.PollPoint(targetPoint, { DoClick: true, PredicatePattern: selectedPattern });
			let selectedGearResult = macroService.PollPattern(patterns.inventory.changeGear.selected);
			equippedPattern = macroService.ClonePattern(patterns.inventory.item.equipped, {
				OffsetCalcType: 'None',
				CenterX: selectedGearResult.Point.X,
				CenterY: selectedGearResult.Point.Y - 110,
				Width: 50,
				Height: 50,
				PathSuffix: `_${selectedGearResult.Point.X}x${selectedGearResult.Point.Y}y`
			});
			equippedResult = macroService.FindPattern(equippedPattern);
			logger.info('equipGear: evaluating gear');
			selectedGear = equippedResult.IsSuccess ? {} : getSingularityStats({ changeGearMode: true, gearType: targetGear.gearType });
			searching = equippedResult.IsSuccess || !matchesTarget(selectedGear);
			if (!searching) {
				doEquip();
				return;
			}
		}
		targetPoint = { Y: 0 };
		shouldContinueScroll = gearSwipeDown();
	}

	if (searching) {
		throw {
			message: 'Target gear not found.',
			targetGear
		}
	}

	function gearSwipeDown() {
		let selectedGearResult = macroService.PollPattern(patterns.inventory.changeGear.selected);
		const swipeDownOriginalBounds = patterns.inventory.changeGear.swipeDown?.Pattern?.RawBounds ||
			patterns.inventory.changeGear.swipeDown.$patterns[0].rawBounds;
		const swipeDownHeight = swipeDownOriginalBounds.height ?? swipeDownOriginalBounds.Height;
		const targetY = selectedGearResult.Point.Y - swipeDownHeight;
		const swipeDownPattern = macroService.ClonePattern(patterns.inventory.changeGear.swipeDown, {
			Y: targetY,
			Path: `inventory.gear.swipeDown_y${targetY}`,
			OffsetCalcType: 'DockRight'
		});
		macroService.SwipePattern(swipeDownPattern);
		sleep(1000);

		const selectedGearMovedResult = macroService.PollPattern(patterns.inventory.changeGear.selected);
		const diff = Math.abs(selectedGearResult.Point.Y - selectedGearMovedResult.Point.Y);
		return diff > 5;	// return true if selected gear got moved enough
	}
}

function equipTalisman(talismanStat) {
	macroService.PollPattern(patterns.inventory.hero.gear.talisman, { DoClick: true, ClickPattern: patterns.inventory.hero.gear.unequip, PredicatePattern: patterns.inventory.changeGear });
	applyFilterGearSets({ talismanStat });

	// pick the first one found
	const cornerResult = macroService.FindPattern(patterns.inventory.changeGear.corner, { Limit: 4 });
	const minYPoint = cornerResult.Points.reduce((minYPoint, p) => (minYPoint = minYPoint.Y <= p.Y ? minYPoint : p));
	macroService.PollPoint(minYPoint, { PredicatePattern: patterns.inventory.changeGear.selected });

	// go back to hero screen
	macroService.PollPattern(patterns.inventory.changeGear.equip, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.unequip });
	macroService.PollPattern(patterns.general.back, { DoClick: true, PrimaryClickInversePredicatePattern: patterns.inventory.hero.gear.changeGear, PredicatePattern: patterns.inventory.hero.gear.changeGear });
}

function equipGearCombo(gearCombo) {
	const armorGearTypes = ['helmet', 'chestArmor', 'gloves', 'boots'];
	let lastArmorFilter = '';

	// to to change gear screen starting from helmet
	macroService.PollPattern(patterns.inventory.hero.gear.helmet, { DoClick: true, ClickPattern: patterns.inventory.hero.gear.unequip, PredicatePattern: patterns.inventory.changeGear });

	for (let armorType of armorGearTypes) {
		const targetGear = gearCombo[armorType];
		macroService.PollPattern(patterns.inventory.changeGear[armorType], { DoClick: true, PredicatePattern: patterns.inventory.changeGear[armorType].selected });
		if (lastArmorFilter !== targetGear.armorSet) {
			applyFilterGearSets({ showSingularityGearOnly: true, clearFilter: true, sets: [targetGear.armorSet] });
			lastArmorFilter = targetGear.armorSet;
		}
		equipGear(targetGear);
	}
}

function removeGearFromPool(resolvedGear, weapons, accessories, armor) {
	const matchesGear = (g1, g2) =>
		g1.focusStat === g2.focusStat && g1.element === g2.element &&
		g1.battleType === g2.battleType && g1.armorSet === g2.armorSet && g1.gearType === g2.gearType;

	const weaponIdx = weapons.findIndex(w => matchesGear(w, resolvedGear.weapon));
	if (weaponIdx === -1) throw { message: "Could not find weapon from pool.", weapon: resolvedGear.weapon, pool: weapons };
	weapons.splice(weaponIdx, 1);	// remove from pool

	const accessoryIdx = accessories.findIndex(a => matchesGear(a, resolvedGear.accessory));
	if (accessoryIdx === -1) throw { message: "Could not find accessory from pool.", accessory: resolvedGear.accessory, pool: accessories };
	accessories.splice(accessoryIdx, 1);	// remove from pool

	const armorTypes = ['helmet', 'chestArmor', 'gloves', 'boots'];
	armorTypes.forEach(at => {
		const idx = armor[at].findIndex(g => matchesGear(g, resolvedGear.armor[at]));
		if (idx === -1) throw { message: `Could not find ${at} from pool.`, [at]: resolvedGear.armor[at], pool: armor[at] };
		
		armor[at].splice(idx, 1);
	});
}

function unequipSingularityGear() {
	globalThis.lastFilterGearSets = undefined;
	const loopPatterns = [patterns.lobby.level, patterns.titles.inventory];

	while (macroService.IsRunning) {
		const loopResult = macroService.PollPattern(loopPatterns);
		switch (loopResult.Path) {
			case 'lobby.level':
				logger.info('unequipSingularityGear: click inventory tab');
				macroService.ClickPattern(patterns.tabs.inventory);
				sleep(500);
				break;
			case 'titles.inventory':
				logger.info('unequipSingularityGear: start');
				const gearTypes = ['weapon', 'accessory', 'helmet', 'chestArmor', 'gloves', 'boots'];
				for (let gearType of gearTypes) {
					macroService.PollPattern(patterns.inventory.filter[gearType], { DoClick: true, PredicatePattern: patterns.inventory.filter[gearType].selected });

					if (['weapon', 'accessory'].includes(gearType)) {
						applyFilterGearSets({ showSingularityGearOnly: true });
					} else {
						applyFilterGearSets({ showSingularityGearOnly: true, sets: ['counterattack', 'lifesteal', 'penetration', 'criticalStrike', 'defense', 'patience', 'speed'] });
					}

					const equippedResult = macroService.FindPattern(patterns.inventory.item.equipped, { Limit: 50 });
					if (equippedResult.IsSuccess) {
						const sortedEquippedPoints = equippedResult.Points.sort((a, b) => {
							// First compare Y values
							const yDiff = a.Y - b.Y;

							// If Y difference is greater than padding, sort by Y
							// Otherwise, sort by X
							return Math.abs(yDiff) > 3 ? yDiff : a.X - b.X;
						});
						for (let p of sortedEquippedPoints) {
							const targetSelectedPattern = macroService.ClonePattern(patterns.inventory.selected, { OffsetCalcType: 'None', CenterX: p.X, CenterY: p.Y + 115, Width: 50, Height: 50, PathSuffix: `_${p.X}x${p.Y}y` });
							macroService.PollPoint(p, { DoClick: true, PredicatePattern: targetSelectedPattern });
							macroService.PollPattern(patterns.inventory.item.unequip, { DoClick: true, PredicatePattern: patterns.inventory.item.unequip.disabled });
						}
					}
				}

				return;
		}
		sleep(1_000);
	}
}

function applyFilterGearSets(opts) {
	if (globalThis.lastFilterGearSets && globalThis.lastFilterGearSets === JSON.stringify(opts)) return;

	const filterResult = macroService.PollPattern([patterns.inventory.filter, patterns.inventory.filter.enabled, patterns.inventory.changeGear.filter, patterns.inventory.changeGear.filter.enabled]);

	if (opts.skipIfFilteredAlready && filterResult.Path.includes('enabled')) {
		return;
	} else {
		macroService.PollPattern([patterns.inventory.filter, patterns.inventory.filter.enabled, patterns.inventory.changeGear.filter, patterns.inventory.changeGear.filter.enabled], { DoClick: true, PredicatePattern: [patterns.inventory.changeGear.filter.apply, patterns.inventory.filter.apply] });
	}

	if (opts.clearFilter) {
		macroService.ClickPattern(patterns.inventory.changeGear.filter.clear);
		sleep(200);
	}


	if (opts.showSingularityGearOnly) macroService.PollPattern(patterns.inventory.changeGear.filter.showSingularityGearOnly.disabled, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.showSingularityGearOnly.enabled });
	if (opts.excludeEquippedGear) macroService.PollPattern(patterns.inventory.changeGear.filter.excludeEquippedGear.disabled, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.excludeEquippedGear.enabled });

	if (opts.primaryStat) {
		macroService.PollPattern(patterns.inventory.changeGear.filter.primartyStat, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.apply2 });
		for (let set of opts.primaryStat) {
			macroService.PollPattern(patterns.inventory.changeGear.filter.primartyStat[set], { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.primartyStat[set].selected });
		}
	}

	if (opts.sets) {
		macroService.PollPattern(patterns.inventory.changeGear.filter.setEffect, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.apply2 });
		for (let set of opts.sets) {
			macroService.PollPattern(patterns.inventory.changeGear.filter.setEffect[set], { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.setEffect[set].selected });
		}
	}

	if (opts.talismanStat) {
		macroService.PollPattern(patterns.inventory.changeGear.filter.teamStat, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.apply2 });
		macroService.PollPattern(patterns.inventory.changeGear.filter.teamStat[opts.talismanStat], { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.teamStat[opts.talismanStat].selected });
	}

	macroService.PollPattern(patterns.inventory.changeGear.filter.apply2, { DoClick: true, PredicatePattern: patterns.inventory.changeGear.filter.apply });
	macroService.PollPattern(patterns.inventory.changeGear.filter.apply, { DoClick: true, PredicatePattern: [patterns.inventory.changeGear.filter.enabled, patterns.inventory.filter.enabled] });

	globalThis.lastFilterGearSets = JSON.stringify(opts);
}

function lockInventory() {
	const padding = 5;
	let lastSelectedResult = { Point: { X: 0, Y: 0 } };
	let selectedResult = macroService.PollPattern(patterns.inventory.selected);
	let isFirstIteration = true;
	let firstItemGrade = null;
	let lockedCount = 0;
	let unlockedCount = 0;
	let processedCount = 0;

	outerLoop: while ((Math.abs(lastSelectedResult.Point.X - selectedResult.Point.X) > 15 ||
		Math.abs(lastSelectedResult.Point.Y - selectedResult.Point.Y) > 15)) {
		if (!macroService.IsRunning) break;

		const itemResultLegendary = macroService.FindPattern(patterns.inventory.item.corner.legendary, { Limit: 100 });
		const itemResultEpic = macroService.FindPattern(patterns.inventory.item.corner.epic, { Limit: 100 });
		const itemResultPoints = [...(itemResultLegendary.Points ?? []), ...(itemResultEpic.Points ?? [])].map(p => ({ X: p.X - 70, Y: p.Y }));
		const minY = selectedResult.Point.Y;
		const selectedRowMinX = selectedResult.Point.X;

		const isSelectedItem = (p) => {
			return Math.abs(p.X - selectedRowMinX) <= 15 && Math.abs(p.Y - minY) <= 15;
		};

		const isAfterSelected = (p) => {
			const isOnSelectedRow = Math.abs(p.Y - minY) <= padding;
			if (isOnSelectedRow) {
				return p.X > selectedRowMinX + padding;
			} else {
				return p.Y > minY + padding;
			}
		};

		const itemsAfterSelected = itemResultPoints
			.filter(p => !isSelectedItem(p) && isAfterSelected(p))
			.sort((a, b) => {
				if (Math.abs(a.Y - b.Y) > padding) {
					return a.Y - b.Y;
				}
				return a.X - b.X;
			});

		const filteredItems = isFirstIteration
			? [selectedResult.Point, ...itemsAfterSelected]
			: itemsAfterSelected;

		for (let i = 0; i < filteredItems.length; i++) {
			if (!macroService.IsRunning) break;

			const item = filteredItems[i];
			const isLastItem = i === filteredItems.length - 1;

			const yellowStarPattern = macroService.ClonePattern(patterns.inventory.item.yellowStar, { OffsetCalcType: 'None', X: item.X, Y: item.Y - 30, Width: 145, Height: 25, PathSuffix: `_${item.X}x${item.Y}y` });
			const yellowStarResult = macroService.FindPattern(yellowStarPattern, { Limit: 6 });
			const numYellowStars = yellowStarResult.Points?.map(p => p).length || 0;

			const redStarPattern = macroService.ClonePattern(patterns.inventory.item.redStar, { OffsetCalcType: 'None', X: item.X, Y: item.Y - 30, Width: 145, Height: 25, PathSuffix: `_${item.X}x${item.Y}y` });
			const redStarResult = macroService.FindPattern(redStarPattern, { Limit: 6 });
			const numRedStars = redStarResult.Points?.map(p => p).length || 0;

			const numStars = numYellowStars + numRedStars;

			if (numStars !== 6) {
				macroService.IsRunning = false;
				break;
			}

			const selectedPattern = macroService.ClonePattern(patterns.inventory.selected, { OffsetCalcType: 'None', CenterX: item.X, CenterY: item.Y, Width: 50, Height: 50, PathSuffix: `_${item.X}x${item.Y}y` });
			macroService.PollPoint({ X: item.X + 60, Y: item.Y - 60 }, { PredicatePattern: selectedPattern });
			sleep(500);

			if (isLastItem) continue;

			let itemStats = getItemStats();

			if (firstItemGrade === null) {
				firstItemGrade = itemStats.itemGrade;
			}

			if (itemStats.itemGrade !== firstItemGrade) {
				macroService.IsRunning = false;
				break;
			}

			if (!['legendary', 'epic'].includes(itemStats.itemGrade)) continue;

			processedCount++;

			if (itemStats.itemGrade === 'legendary') {
				if (numYellowStars !== 6) continue;

				const numDesiredStats = itemStats.desiredStats.filter(stat =>
					[itemStats.secondary1, itemStats.secondary2, itemStats.secondary3, itemStats.secondary4].includes(stat)
				).length;

				const shouldLock = itemStats.desiredPoints >= 7 && numDesiredStats >= 3;
				const lockedPattern = macroService.ClonePattern(patterns.inventory.item.locked, { OffsetCalcType: 'None', CenterX: item.X + 10, CenterY: item.Y - 80, Width: 50, Height: 50, PathSuffix: `_${item.X}x${item.Y}y` });

				if (shouldLock) {
					macroService.PollPattern(patterns.inventory.item.stat.unlocked, { DoClick: true, ClickPattern: patterns.inventory.item.stat.lockToggledMessage, PredicatePattern: lockedPattern });
					lockedCount++;
				} else {
					const lockedResult = macroService.FindPattern(lockedPattern);
					if (lockedResult.IsSuccess) {
						macroService.PollPattern(patterns.inventory.item.stat.locked, { DoClick: true, ClickPattern: patterns.inventory.item.stat.lockToggledMessage, InversePredicatePattern: lockedPattern });
					}
					unlockedCount++;
				}
			} else {
				const lockedPattern = macroService.ClonePattern(patterns.inventory.item.locked, { OffsetCalcType: 'None', CenterX: item.X + 10, CenterY: item.Y - 80, Width: 50, Height: 50, PathSuffix: `_${item.X}x${item.Y}y` });
				const lockedResult = macroService.FindPattern(lockedPattern);
				if (lockedResult.IsSuccess) continue;

				if (numRedStars === 0 && itemStats.desiredPoints >= 6) {
					macroService.PollPattern(patterns.inventory.enhance, { DoClick: true, PredicatePattern: patterns.titles.improveGear });
					macroService.PollPattern(patterns.inventory.improveGear.reforge, { DoClick: true, PredicatePattern: patterns.inventory.improveGear.reforge.reforge });
					macroService.PollPattern(patterns.inventory.improveGear.reforge.reforge, { DoClick: true, IntervalDelayMs: 4_000, PrimaryClickInversePredicatePattern: patterns.inventory.improveGear.reforge.redStar, PredicatePattern: patterns.inventory.improveGear.reforge.redStar });
					macroService.PollPattern(patterns.general.back, { DoClick: true, PrimaryClickPredicatePattern: patterns.titles.improveGear, PredicatePattern: patterns.titles.inventory });

					lastSelectedResult = { Point: { X: 0, Y: 0 } };
					selectedResult = macroService.PollPattern(patterns.inventory.selected);
					isFirstIteration = true;
					continue outerLoop;
				}

				const numDesiredStats = itemStats.desiredStats.filter(stat =>
					[itemStats.secondary1, itemStats.secondary2, itemStats.secondary3, itemStats.secondary4].includes(stat)
				).length;

				if (itemStats.desiredPoints >= 8 && numDesiredStats >= 3) {
					macroService.PollPattern(patterns.inventory.item.stat.unlocked, { DoClick: true, ClickPattern: patterns.inventory.item.stat.lockToggledMessage, PredicatePattern: lockedPattern });
					lockedCount++;
				}
			}

			sleep(1_000);
		}

		if (!macroService.IsRunning) break;
		isFirstIteration = false;
		lastSelectedResult = selectedResult;
		macroService.SwipePattern(patterns.inventory.swipeDown);
		sleep(2_000);
		selectedResult = macroService.PollPattern(patterns.inventory.selected);
	}

	const searchType = firstItemGrade === 'legendary' ? 'Legendary' : 'Epic';
	const summary = `Inventory processing complete.\nSearch type: ${searchType}\nProcessed: ${processedCount}\nLocked: ${lockedCount}\nUnlocked: ${unlockedCount}`;
	return summary;
}

function sellInventory() {
	const loopPatterns = [patterns.lobby.level, patterns.titles.inventory];
	const daily = dailyManager.GetCurrentDaily();
	const weekly = weeklyManager.GetCurrentWeekly();
	const doDismantle = !weekly.doInventory.sell.doDismantleOnce.IsChecked;

	if (daily.doInventory.sell.IsChecked && !settings.doInventory.sell.forceRun.Value) {
		return "Script already completed. Uncheck done to override daily flag.";
	}

	while (macroService.IsRunning) {
		const loopResult = macroService.PollPattern(loopPatterns);
		switch (loopResult.Path) {
			case 'lobby.level':
				logger.info('sellInventory: click inventory tab');
				macroService.ClickPattern(patterns.tabs.inventory);
				sleep(500);
				break;
			case 'titles.inventory':
				logger.info('sellInventory: go to survey hub');
				sellNormalSuperiorAndEpic(doDismantle);
				sellLowStarLegendary(doDismantle);
				//sellLowStarEpic(doDismantle);

				if (macroService.IsRunning) {
					if (doDismantle) weekly.doInventory.sell.doDismantleOnce.IsChecked = true;
					daily.doInventory.sell.IsChecked = true;
				}
				return;
		}
		sleep(1_000);
	}

	function sellNormalSuperiorAndEpic(doDismantle) {
		const action = doDismantle ? 'dismantle' : 'sell';

		macroService.PollPattern(patterns.inventory[action], { DoClick: true, PredicatePattern: patterns.inventory.sell.auto });
		macroService.PollPattern(patterns.inventory.sell.auto, { DoClick: true, PredicatePattern: patterns.inventory.sell.auto.apply });
		macroService.PollPattern(patterns.inventory.sell.auto.grade.normal.disabled, { DoClick: true, PredicatePattern: patterns.inventory.sell.auto.grade.normal.enabled });
		macroService.PollPattern(patterns.inventory.sell.auto.grade.superior.disabled, { DoClick: true, PredicatePattern: patterns.inventory.sell.auto.grade.superior.enabled });
		macroService.PollPattern(patterns.inventory.sell.auto.grade.epic.disabled, { DoClick: true, PredicatePattern: patterns.inventory.sell.auto.grade.epic.enabled });

		const sellResult = macroService.PollPattern(patterns.inventory.sell.auto.apply, { DoClick: true, PredicatePattern: [patterns.inventory[action].enabled, patterns.inventory[action].disabled] });
		if (sellResult.PredicatePath === `inventory.${action}.disabled`) {
			return;
		}
		macroService.PollPattern(patterns.inventory[action].enabled, { DoClick: true, PredicatePattern: patterns.inventory.sell.ok });
		macroService.PollPattern(patterns.inventory.sell.ok, { DoClick: true, PredicatePattern: patterns.general.tapEmptySpace });
		macroService.PollPattern(patterns.general.tapEmptySpace, { DoClick: true, PredicatePattern: patterns.titles.inventory });
	}

	function sellLowStarEpic(doDismantle) {
		const action = doDismantle ? 'dismantle' : 'sell';
		macroService.PollPattern(patterns.inventory[action], { DoClick: true, PredicatePattern: patterns.inventory.sell.auto });
		macroService.PollPattern(patterns.inventory.sell.auto, { DoClick: true, PredicatePattern: patterns.inventory.sell.auto.apply });
		for (let i = 1; i < 6; i++) {
			macroService.PollPattern(patterns.inventory.filter.starLevel[i].disabled, { DoClick: true, PredicatePattern: patterns.inventory.filter.starLevel[i].enabled });
		}
		macroService.PollPattern(patterns.inventory.sell.auto.grade.epic.disabled, { DoClick: true, PredicatePattern: patterns.inventory.sell.auto.grade.epic.enabled });

		const sellResult = macroService.PollPattern(patterns.inventory.sell.auto.apply, { DoClick: true, PredicatePattern: [patterns.inventory[action].enabled, patterns.inventory[action].disabled] });
		if (sellResult.PredicatePath === `inventory.${action}.disabled`) {
			return;
		}
		macroService.PollPattern(patterns.inventory[action].enabled, { DoClick: true, PredicatePattern: patterns.inventory.sell.ok });
		macroService.PollPattern(patterns.inventory.sell.ok, { DoClick: true, PredicatePattern: patterns.general.tapEmptySpace });
		macroService.PollPattern(patterns.general.tapEmptySpace, { DoClick: true, PredicatePattern: patterns.titles.inventory });
	}

	function sellLowStarLegendary(doDismantle) {
		const action = doDismantle ? 'dismantle' : 'sell';
		macroService.PollPattern(patterns.inventory[action], { DoClick: true, PredicatePattern: patterns.inventory.sell.auto });
		macroService.PollPattern(patterns.inventory.sell.auto, { DoClick: true, PredicatePattern: patterns.inventory.sell.auto.apply });
		for (let i = 1; i < 6; i++) {
			macroService.PollPattern(patterns.inventory.filter.starLevel[i].disabled, { DoClick: true, PredicatePattern: patterns.inventory.filter.starLevel[i].enabled });
		}
		macroService.PollPattern(patterns.inventory.sell.auto.grade.legendary.disabled, { DoClick: true, PredicatePattern: patterns.inventory.sell.auto.grade.legendary.enabled });

		const sellResult = macroService.PollPattern(patterns.inventory.sell.auto.apply, { DoClick: true, PredicatePattern: [patterns.inventory[action].enabled, patterns.inventory[action].disabled] });
		if (sellResult.PredicatePath === `inventory.${action}.disabled`) {
			return;
		}
		macroService.PollPattern(patterns.inventory[action].enabled, { DoClick: true, PredicatePattern: patterns.inventory.sell.ok });
		macroService.PollPattern(patterns.inventory.sell.ok, { DoClick: true, PredicatePattern: patterns.general.tapEmptySpace });
		macroService.PollPattern(patterns.general.tapEmptySpace, { DoClick: true, PredicatePattern: patterns.titles.inventory });
	}
}

function findBestWeapon(weaponList, opts = {}) {
	// battleType always needs to match

	// best case scenario: matching focusStat and element
	let idx = weaponList.findIndex(w => w.battleType === opts.battleType && w.focusStat === opts.focusStat && w.element === opts.element);
	if (idx !== -1) return idx;

	// matching focusStat and element is noElement
	idx = weaponList.findIndex(w => w.battleType === opts.battleType && w.focusStat === opts.focusStat && w.element === 'noElement');
	if (idx !== -1) return idx;

	// matching focusStat
	idx = weaponList.findIndex(w => w.battleType === opts.battleType && w.focusStat === opts.focusStat);
	if (idx !== -1) return idx;

	// just take whatever
	idx = weaponList.findIndex(w => w.battleType === opts.battleType);
	if (idx !== -1) return idx;

	throw new Error(`No valid gear combination found for battleType='${opts.battleType}' focusStat='${opts.focusStat}', element='${opts.element}'`);
}

function findBestAccessory(accessoryList, opts = {}) {
	// battleType always needs to match

	// best case scenario: matching focusStat and element
	let idx = accessoryList.findIndex(a => a.battleType === opts.battleType && a.focusStat === opts.focusStat && a.element === opts.element);
	if (idx !== -1) return idx;

	// matching focusStat and element is noElement
	idx = accessoryList.findIndex(a => a.battleType === opts.battleType && a.focusStat === opts.focusStat && a.element === 'noElement');
	if (idx !== -1) return idx;

	// matching focusStat
	idx = accessoryList.findIndex(a => a.battleType === opts.battleType && a.focusStat === opts.focusStat);
	if (idx !== -1) return idx;

	// just take whatever
	idx = accessoryList.findIndex(a => a.battleType === opts.battleType);
	if (idx !== -1) return idx;

	throw new Error(`No valid gear combination found for battleType='${opts.battleType}' focusStat='${opts.focusStat}', element='${opts.element}'`);
}

function findOptimalArmorCombination(armor, opts = {}) {
	let bestCombination = null;
	let bestPoints = 0;
	
	// Evaluate all possible combinations and keep track of the best one
	for (const helmet of armor.helmet) {
		// by default don't do speed if not healer
		if (opts.battleType !== 'healer' && opts.armorSet !== 'speed' && opts.armorSet2 !== 'speed' && helmet.armorSet === 'speed') continue;

		for (const chestArmor of armor.chestArmor) {
			if (opts.battleType !== 'healer' && opts.armorSet !== 'speed' && opts.armorSet2 !== 'speed' && chestArmor.armorSet === 'speed') continue;

			for (const gloves of armor.gloves) {
				if (opts.battleType !== 'healer' && opts.armorSet !== 'speed' && opts.armorSet2 !== 'speed' && gloves.armorSet === 'speed') continue;

				for (const boots of armor.boots) {
					if (opts.battleType !== 'healer' && opts.armorSet !== 'speed' && opts.armorSet2 !== 'speed' && boots.armorSet === 'speed') continue;

					const combination = [helmet, chestArmor, gloves, boots];

					const result = validateAndScoreCombination(combination, opts);
					if (result.isValid && result.totalPoints > bestPoints) {
						bestPoints = result.totalPoints;
						bestCombination = {
							points: result.totalPoints,
							targetArmorSet: opts.armorSet,
							targetArmorSet2: opts.armorSet2,
							targetElement: opts.element,
							targetFocustStat: opts.focusStat,
							helmet,
							chestArmor,
							gloves,
							boots
						};
					}
				}
			}
		}
	}

	if (bestCombination) {
		//throw bestCombination;
		return bestCombination;
	}

	throw new Error(`No valid gear combination found for focusStat='${opts.focusStat}', element='${opts.element}', armorSet='${opts.armorSet}'`);
}

function validateAndScoreCombination(combination, opts) {
	const preferredFocusStat = opts.focusStat;
	const preferredArmorSet = opts.armorSet;
	const preferredArmorSet2 = opts.armorSet2;
	const preferredElement = opts.element;
	let preferredArmorSetCount = 0, preferredArmorSet2Count = 0;
	let otherArmorSet = [];

	for (let armor of combination) {
		if (preferredArmorSetCount < 2 && armor.armorSet == preferredArmorSet) preferredArmorSetCount++;
		else if (preferredArmorSet2Count < 2 && armor.armorSet == preferredArmorSet2) preferredArmorSet2Count++;
		else {
			otherArmorSet.push(armor);
		}
	}

	if (preferredArmorSet && preferredArmorSet != "none" && preferredArmorSetCount < 2) {
		return { isValid: false, totalPoints: 0, message: `Not enough preferred armor set: ${preferredArmorSet}` };
	}

	if (preferredArmorSet2 && preferredArmorSet2 != "none" && preferredArmorSet2Count < 2) {
		return { isValid: false, totalPoints: 0, message: `Not enough preferred armor set2: ${preferredArmorSet2}` };
	}

	// The remaining 2 gear pieces must match each other
	if (otherArmorSet.length > 0 && otherArmorSet[0].armorSet != otherArmorSet[1].armorSet) {
		return { isValid: false, totalPoints: 0, message: `Remaining armor set besides preferred armor doesn't match` };
	}

	let points = 0, pointsFromElement = 0;

	// Element matching
	for (let gear of combination) {
		if (gear.element === preferredElement) {
			pointsFromElement += 40;
		} else if (gear.element === 'noElement') {
			pointsFromElement += 20;
		}
		if (pointsFromElement >= 60) break;
	}
	points += pointsFromElement;

	// Focus stat matching
	for (let gear of combination) {
		if (gear.focusStat === preferredFocusStat) {
			points += 1;
		}
	}

	if (points < 60) {
		return { isValid: false, totalPoints: points };
	}

	return { isValid: true, totalPoints: points };
}

function getItemStats() {
	const topLeft = macroService.GetTopLeft();
	const item = { totalPoints: 0, desiredPoints: 0, desiredStats: [] };
	const itemGradePatterns = ['legendary', 'epic', 'superior'].map(ig => patterns.inventory.item.stat2.grade[ig]);
	const itemTypePatterns = ['weapon', 'accessory', 'helmet', 'chestArmor', 'gloves', 'boots'].map(it => patterns.inventory.item.stat2.type[it]);
	const itemStatTypePatterns = ['health', 'speed', 'attack', 'defense', 'critChance', 'critDmg', 'dmgIncrease', 'dmgReduction', 'effectiveness', 'resilience', 'penetration', 'critDmgReduction'].map(ist => patterns.inventory.item.stat2.statType[ist]);
	item.itemGrade = macroService.PollPattern(itemGradePatterns).Path?.split('.').pop();
	item.itemType = macroService.PollPattern(itemTypePatterns).Path?.split('.').pop();

	const primary1CloneOpts = {
		PathSuffix: '_primary1',
		OffsetCalcType: 'DockLeft',
		BoundsPattern: patterns.inventory.item.stat2.primary1
	};
	const primary1Patterns = itemStatTypePatterns.map(p => macroService.ClonePattern(p, primary1CloneOpts));
	item.primary1 = macroService.PollPattern(primary1Patterns).Path?.split('.').pop()?.split('_')[0];

	if (item.itemType === 'weapon') {
		const primary2CloneOpts = {
			PathSuffix: '_primary2',
			OffsetCalcType: 'DockLeft',
			BoundsPattern: patterns.inventory.item.stat2.primary2
		};
		const primary2Patterns = itemStatTypePatterns.map(p => macroService.ClonePattern(p, primary2CloneOpts));
		item.primary2 = macroService.PollPattern(primary2Patterns).Path?.split('.').pop()?.split('_')[0];
	} else {
		item.primary2 = '';
	}

	for (let i = 1; i <= 4; i++) {
		const secondaryCloneOpts = {
			PathSuffix: `_secondary${i}`,
			OffsetCalcType: 'DockLeft',
			BoundsPattern: patterns.inventory.item.stat2[`secondary${i}`]
		};
		const plusPattern = macroService.ClonePattern(patterns.inventory.item.stat2.plus, secondaryCloneOpts);
		const plusResult = macroService.FindPattern(plusPattern);
		if (!plusResult.IsSuccess) {
			item[`secondary${i}`] = '';
			item[`secondary${i}ValueType`] = '';
			continue;
		}

		const percentPattern = macroService.ClonePattern(patterns.inventory.item.stat2.percent, secondaryCloneOpts);
		const percentResult = macroService.FindPattern(percentPattern);
		const isPct = percentResult.IsSuccess;
		item[`secondary${i}ValueType`] = isPct ? 'pct' : 'flat';

		const plusWidth = patterns.inventory.item.stat2.plus?.Pattern?.RawBounds?.Width || patterns.inventory.item.stat2.plus.$patterns[0].rawBounds.width;
		const percentWidth = patterns.inventory.item.stat2.percent?.Pattern?.RawBounds?.Width || patterns.inventory.item.stat2.percent.$patterns[0].rawBounds.width;
		const plusHeight = patterns.inventory.item.stat2.plus?.Pattern?.RawBounds?.Height || patterns.inventory.item.stat2.plus.$patterns[0].rawBounds.height;
		const valueBounds = {
			X: plusResult.Point.X + (plusWidth / 2.0) + 4,
			Y: plusResult.Point.Y - (plusHeight / 2.0) - 2,
			Height: plusHeight + 4,
			Width: isPct ?
				(percentResult.Point.X - plusResult.Point.X - (plusWidth / 2.0) - (percentWidth / 2.0) - 5) :
				(secondaryCloneOpts.RawBounds.X + secondaryCloneOpts.RawBounds.Width - plusResult.Point.X - (plusWidth / 2.0)) + topLeft.X
		}

		item[`secondary${i}Value`] = macroService.FindTextWithBounds(valueBounds, '.0123456789');
		if (!item[`secondary${i}Value`] || item[`secondary${i}Value`].trim() === '') {
			throw { message: `Failed to read secondary${i}Value from OCR`, item, valueBounds };
		}

		const secondaryPatterns = itemStatTypePatterns.map(p => macroService.ClonePattern(p, secondaryCloneOpts));
		item[`secondary${i}`] = macroService.PollPattern(secondaryPatterns).Path?.split('.').pop()?.split('_')[0];
	}

	const armorItemTypes = ['helmet', 'chestArmor', 'gloves', 'boots'];
	if (['legendary', 'epic'].includes(item.itemGrade) && armorItemTypes.includes(item.itemType)) {
		const armorSets = ['attack', 'defense', 'life', 'lifesteal', 'speed', 'criticalHit', 'criticalStrike', 'mitigation',
			'fortification', 'effectiveness', 'resilience', 'counterattack', 'penetration', 'revenge', 'patience',
			'pulverization', 'immunity', 'swiftness', 'weakness', 'augmentation'];
		const armorSetPatterns = armorSets.map(as => patterns.inventory.item.stat2.sets[as]);
		item.itemEffect = macroService.PollPattern(armorSetPatterns).Path?.split('.').pop();
	}

	validateItem(item);
	calculatePoints(item);

	return item;

	function validateItem(item) {
		const validGrades = ['legendary', 'epic', 'superior'];
		const validTypes = ['weapon', 'accessory', 'helmet', 'chestArmor', 'gloves', 'boots'];
		const validStats = ['health', 'speed', 'attack', 'defense', 'critChance', 'critDmg',
			'dmgIncrease', 'dmgReduction', 'effectiveness', 'resilience', 'penetration', 'critDmgReduction'];

		function createError(message) {
			return { message, item };
		}

		if (item.itemGrade && !validGrades.includes(item.itemGrade)) {
			throw createError(`Unexpected item grade: "${item.itemGrade}". Expected: ${validGrades.join(' or ')}`);
		}

		if (item.itemType && !validTypes.includes(item.itemType)) {
			throw createError(`Unexpected item type: "${item.itemType}". Expected: ${validTypes.join(' or ')}`);
		}

		if (item.primary1 && !validStats.includes(item.primary1)) {
			throw createError(`Unexpected primary1 stat: "${item.primary1}". Valid stats: ${validStats.join(', ')}`);
		}
		if (item.primary2 && !validStats.includes(item.primary2)) {
			throw createError(`Unexpected primary2 stat: "${item.primary2}". Valid stats: ${validStats.join(', ')}`);
		}

		for (let i = 1; i <= 4; i++) {
			const statName = item[`secondary${i}`];
			const statType = item[`secondary${i}ValueType`];

			if (statName && statName !== '') {
				if (!validStats.includes(statName)) {
					throw createError(`Unexpected secondary${i} stat: "${statName}". Valid stats: ${validStats.join(', ')}`);
				}
			}

			if (statType && statType !== 'flat' && statType !== 'pct') {
				throw createError(`Unexpected value type for secondary${i}: "${statType}". Expected: flat or pct`);
			}
		}

		const armorTypes = ['helmet', 'chestArmor', 'gloves', 'boots'];
		const validEffects = ['attack', 'defense', 'life', 'lifesteal', 'speed', 'criticalHit', 'criticalStrike', 'mitigation', 'fortification', 'effectiveness', 'resilience', 'counterattack', 'penetration', 'revenge', 'patience', 'pulverization', 'immunity', 'swiftness', 'weakness', 'augmentation'];
		if (armorTypes.includes(item.itemType) && item.itemEffect) {
			if (!validEffects.includes(item.itemEffect)) {
				throw createError(`Unexpected item effect: "${item.itemEffect}". Expected: ${validEffects.join(', ')}`);
			}
		}
	}

	function calculatePoints(item) {
		const pointValues = {
			'health_flat': 1 / 73,
			'speed_flat': 1 / 3,
			'attack_flat': 1 / 40,
			'defense_flat': 1 / 40,
			'health_pct': 1 / 3,
			'attack_pct': 1 / 4,
			'defense_pct': 1 / 4,
			'critChance_pct': 1 / 3,
			'critDmg_pct': 1 / 4,
			'dmgIncrease_pct': 1 / 2,
			'dmgReduction_pct': 1 / 2.4,
			'effectiveness_pct': 1 / 2.5,
			'resilience_pct': 1 / 2.5
		};

		let totalPoints = 0;
		let desiredPoints = 0;
		let desiredStats = ['critDmg', 'speed', 'critChance', 'dmgIncrease'];

		if (item.itemType === 'accessory' && item.primary1 && !desiredStats.includes(item.primary1)) {
			desiredStats.push(item.primary1);
		}

		if (item.itemType === 'accessory' && !['attack', 'defense', 'health'].includes(item.primary1)) {
			const mainStats = ['attack', 'defense', 'health'];
			let highestMainStat = null;
			let highestMainStatValue = 0;

			for (let i = 1; i <= 4; i++) {
				const statName = item[`secondary${i}`];
				const statValue = parseFloat(item[`secondary${i}Value`]);
				const statType = item[`secondary${i}ValueType`];

				if (mainStats.includes(statName) && statType === 'pct' && statValue > highestMainStatValue) {
					highestMainStat = statName;
					highestMainStatValue = statValue;
				}
			}

			if (highestMainStat) {
				desiredStats.push(highestMainStat);
			}
		}

		const armorTypes = ['helmet', 'chestArmor', 'gloves', 'boots'];
		if (armorTypes.includes(item.itemType)) {
			if (item.itemEffect === 'attack') {
				if (!desiredStats.includes('attack')) {
					desiredStats.push('attack');
				}
			} else if (item.itemEffect === 'defense') {
				if (!desiredStats.includes('defense')) {
					desiredStats.push('defense');
				}
			} else if (item.itemEffect === 'life') {
				if (!desiredStats.includes('health')) {
					desiredStats.push('health');
				}
			} else if (item.itemEffect === 'lifesteal') {
				addHighestMainStat(item, desiredStats);
			} else if (item.itemEffect === 'effectiveness') {
				if (!desiredStats.includes('effectiveness')) {
					desiredStats.push('effectiveness');
				}
				addHighestMainStat(item, desiredStats);
			} else if (item.itemEffect === 'revenge') {
				if (!desiredStats.includes('attack')) {
					desiredStats.push('attack');
				}
			} else if (item.itemEffect === 'patience') {
				if (!desiredStats.includes('defense')) {
					desiredStats.push('defense');
				}
			} else if (item.itemEffect === 'resilience') {
				if (!desiredStats.includes('resilience')) {
					desiredStats.push('resilience');
				}
				addHighestMainStat(item, desiredStats);
			} else {
				addHighestMainStat(item, desiredStats);
			}
		}

		for (let i = 1; i <= 4; i++) {
			const statName = item[`secondary${i}`];
			const statValue = item[`secondary${i}Value`];
			const statType = item[`secondary${i}ValueType`];

			if (statName && statValue !== undefined && statType) {
				const key = `${statName}_${statType}`;
				const pointMultiplier = pointValues[key];

				if (pointMultiplier) {
					const points = statValue * pointMultiplier;
					totalPoints += points;

					const isAccessory = item.itemType === 'accessory';
					const isArmor = ['helmet', 'chestArmor', 'gloves', 'boots'].includes(item.itemType);

					const isDesired = desiredStats.includes(statName) &&
						(statName === 'critDmg' || statName === 'speed' || statName === 'critChance' || statName === 'dmgIncrease' ||
							(isAccessory && statName === item.primary1 && statType === 'pct') ||
							(isAccessory && ['attack', 'defense', 'health'].includes(statName) && statName !== item.primary1 && statType === 'pct') ||
							(isArmor && ['attack', 'defense', 'health', 'dmgIncrease', 'dmgReduction', 'resilience', 'effectiveness'].includes(statName) && statType === 'pct'));

					if (isDesired) {
						desiredPoints += points;
					}
				}
			}
		}

		item.totalPoints = Math.round(totalPoints * 100) / 100;
		item.desiredPoints = Math.round(desiredPoints * 100) / 100;
		item.desiredStats = desiredStats;

		if (item.totalPoints % 1 !== 0) {
			throw {
				message: `Invalid total points: ${item.totalPoints}. Points must be whole numbers, not fractions. This likely indicates OCR errors in stat values.`,
				item
			};
		}
		if (item.desiredPoints % 1 !== 0) {
			throw {
				message: `Invalid desired points: ${item.desiredPoints}. Points must be whole numbers, not fractions. This likely indicates OCR errors in stat values.`,
				item
			};
		}

		if (item.totalPoints > 24) {
			throw {
				message: `Invalid total points: ${item.totalPoints}. Maximum possible is 24 points. This likely indicates OCR errors in stat values.`,
				item
			};
		}
	}

	function addHighestMainStat(item, desiredStats) {
		const mainStats = ['attack', 'defense', 'health', 'dmgIncrease'];
		let highestMainStat = null;
		let highestMainStatValue = 0;

		for (let i = 1; i <= 4; i++) {
			const statName = item[`secondary${i}`];
			const statValue = parseFloat(item[`secondary${i}Value`]);
			const statType = item[`secondary${i}ValueType`];

			if (mainStats.includes(statName) && statType === 'pct' && statValue > highestMainStatValue) {
				highestMainStat = statName;
				highestMainStatValue = statValue;
			}
		}

		if (highestMainStat && !desiredStats.includes(highestMainStat)) {
			desiredStats.push(highestMainStat);
		}
	}
}

function getSingularityStats(opts = { changeGearMode: false }) {
	const xOffSet = opts.changeGearMode ? 608 : 0;
	let gearType = opts.gearType;
	if (!gearType) {
		const itemTypePatterns = ['weapon', 'accessory', 'helmet', 'chestArmor', 'gloves', 'boots'].map(it => {
			return macroService.ClonePattern(patterns.inventory.item.stat2.type[it], {
				PathSuffix: `_x${xOffSet}`,
				Offset: { X: xOffSet }
			});
		});
		gearType = macroService.PollPattern(itemTypePatterns).Path?.split(/[._]/).at(-2);
	}

	const itemStatTypePatterns = ['health', 'speed', 'attack', 'defense', 'critChance', 'critDmg', 'dmgIncrease', 'dmgReduction', 'effectiveness', 'resilience', 'penetration', 'critDmgReduction'].map(ist => patterns.inventory.item.stat2.statType[ist]);

	let focusStat, armorSet, battleType;

	if (gearType === 'weapon') {
		const primary2Patterns = itemStatTypePatterns.map(p => macroService.ClonePattern(p, {
			PathSuffix: `_x${xOffSet}`,
			Offset: { X: xOffSet },
			BoundsPattern: patterns.inventory.item.stat2.primary2
		}));
		focusStat = macroService.PollPattern(primary2Patterns).Path?.split(/[._]/).at(-2);
	} else if (gearType === 'accessory') {
		const primary1CloneOpts = {
			PathSuffix: '_primary1',
			OffsetCalcType: 'DockLeft',
			Offset: { X: xOffSet },
			BoundsPattern: patterns.inventory.item.stat2.primary1
		};
		const primary1Patterns = itemStatTypePatterns.map(p => macroService.ClonePattern(p, primary1CloneOpts));
		const primary1Stat = macroService.PollPattern(primary1Patterns).Path?.split(/[._]/).at(-2);
		if (['health', 'attack', 'defense', 'critChance'].includes(primary1Stat)) {
			focusStat = primary1Stat;
		}
	} else {	// armor
		//const armorSets = ['attack', 'defense', 'life', 'lifesteal', 'speed', 'criticalHit', 'criticalStrike', 'mitigation',
		//	'fortification', 'effectiveness', 'resilience', 'counterattack', 'penetration', 'revenge', 'patience',
		//	'pulverization', 'immunity', 'swiftness', 'weakness', 'augmentation'];
		const armorSets = ['lifesteal', 'criticalStrike', 'counterattack', 'penetration', 'defense', 'patience', 'speed'];
		const armorSetPatterns = armorSets
			.map(as => {
				return macroService.ClonePattern(patterns.inventory.item.stat2.sets[as], {
					PathSuffix: `_x${xOffSet}`,
					Offset: { X: xOffSet }
				});
			});
		armorSet = macroService.PollPattern(armorSetPatterns).Path?.split(/[._]/).at(-2);
	}

	if (['weapon', 'accessory'].includes(gearType)) {
		const battleTypes = ['defender', 'striker', 'ranger', 'mage', 'healer'];
		const battleTypePatterns = battleTypes
			.map(bt => {
				return macroService.ClonePattern(patterns.inventory.item.stat.battleType[bt], {
					PathSuffix: `_x${xOffSet}`,
					Offset: { X: xOffSet }
				});
			});
		battleType = macroService.PollPattern(battleTypePatterns).Path?.split(/[._]/).at(-2);
	}

	if (!focusStat) {
		const focusStatTypePatterns = ['health', 'attack', 'defense'].map(ist => patterns.inventory.item.stat2.statType[ist]);
		const focusStatCloneOpts = {
			PathSuffix: '_focusStat',
			OffsetCalcType: 'None',
			Offset: { X: xOffSet },
			BoundsPattern: patterns.inventory.changeGear.stats
		};
		const focusStatPatterns = focusStatTypePatterns.map(p => macroService.ClonePattern(p, focusStatCloneOpts));
		focusStat = focusStatPatterns.reduce((acc, p) => {
			const r = macroService.FindPattern(p);
			const stat = p.Path.split(/[._]/).at(-2);
			return r.IsSuccess ? stat : acc;
		}, 'none');
	}

	const elementEffectPatterns = ['earth', 'water', 'fire', 'light', 'dark', 'noElement', 'dimensionalSingularity']
		.map(e => {
			return macroService.ClonePattern(patterns.inventory.changeGear.effects[e], {
				PathSuffix: `_x${xOffSet}`,
				Offset: { X: xOffSet }
			});
		});
	const elementResultPattern = macroService.PollPattern(elementEffectPatterns);
	const element = elementResultPattern?.Path?.split(/[._]/).at(-2);

	return { focusStat, element, battleType, armorSet, gearType };
}
