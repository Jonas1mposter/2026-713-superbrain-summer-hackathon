/**
 * 星愈孤独症儿童专用食谱数据库
 *
 * 数据基于以下研究参考：
 * - GFCF（无麸质无酪蛋白）饮食对部分自闭症儿童可能有益
 * - 富含Omega-3的食物有助于神经发育
 * - 避免人工色素、防腐剂和高糖
 * - 增加益生菌、发酵食品
 * - 注重重金属低的食物（避免大型海鱼）
 *
 * 每条食谱字段：
 *   id           唯一编号
 *   name         食谱名称
 *   category     分类: breakfast / lunch / dinner / snack
 *   suitableFor  适合人群标签: gut(肠胃) / behavior(行为) / mood(情绪) / skin(皮肤) / focus(专注)
 *   difficulty   难度: 1(简单) / 2(中等) / 3(复杂)
 *   cookTime     制作时间
 *   ingredients  食材列表
 *   steps        制作步骤
 *   benefits     对孤独症儿童的具体益处
 *   avoid        应避免同时摄入的食物
 *   tags         标签: GFCF / 无色素 / 高纤维 / 富Omega3 / 益生菌
 *   ageRange     适合年龄
 */

// 10个核心食谱
export const RECIPES = [
    {
        id: 'r001',
        name: '蓝莓燕麦能量碗',
        category: 'breakfast',
        suitableFor: ['focus', 'mood', 'gut'],
        difficulty: 1,
        cookTime: '10分钟',
        ageRange: '2-12岁',
        tags: ['GFCF', '富Omega3', '无色素', '高纤维'],
        ingredients: [
            '无麸质燕麦 30g',
            '蓝莓 50g（新鲜或冷冻）',
            '亚麻籽粉 5g',
            '无糖杏仁奶 150ml',
            '香蕉 1/2根切片',
            '核桃碎 10g'
        ],
        steps: [
            '燕麦加杏仁奶小火煮5分钟至浓稠',
            '加入亚麻籽粉搅拌均匀',
            '倒入碗中，铺上蓝莓、香蕉片、核桃碎'
        ],
        benefits: '蓝莓富含花青素保护神经；亚麻籽提供Omega-3脂肪酸；燕麦稳定血糖有助于情绪稳定；核桃补充DHA前体。整个食谱无人工色素和酪蛋白。',
        avoid: '避免与高糖食物同时食用；如对坚果过敏可去除核桃改用葵花籽'
    },
    {
        id: 'r002',
        name: '三文鱼藜麦蔬菜饭',
        category: 'lunch',
        suitableFor: ['focus', 'behavior', 'gut', 'skin'],
        difficulty: 2,
        cookTime: '25分钟',
        ageRange: '3-15岁',
        tags: ['GFCF', '富Omega3', '优质蛋白'],
        ingredients: [
            '三文鱼 80g（深海小银鲑更佳）',
            '藜麦 50g',
            '西兰花 50g',
            '胡萝卜 30g',
            '柠檬 1/4个',
            '海盐少许',
            '橄榄油 5ml'
        ],
        steps: [
            '藜麦洗净加水1:2煮15分钟至开花',
            '三文鱼撒海盐煎5分钟至两面金黄',
            '西兰花胡萝卜焯水2分钟',
            '装盘后挤柠檬汁，淋橄榄油'
        ],
        benefits: '三文鱼含Omega-3（EPA/DHA）有助于大脑发育和情绪调节；藜麦是完全蛋白含全部必需氨基酸；西兰花含萝卜硫素支持肝脏解毒。建议每周2-3次。',
        avoid: '避免与含汞高的大型鱼同食；如对海鲜过敏可换为鸡胸肉'
    },
    {
        id: 'r003',
        name: '无麸质鸡肉蔬菜丸',
        category: 'lunch',
        suitableFor: ['behavior', 'gut', 'focus'],
        difficulty: 2,
        cookTime: '30分钟',
        ageRange: '2-12岁',
        tags: ['GFCF', '高蛋白', '挑食友好'],
        ingredients: [
            '鸡胸肉 150g',
            '胡萝卜 30g',
            '西葫芦 30g',
            '无麸质燕麦 20g',
            '鸡蛋 1个',
            '姜末少许',
            '海盐少许'
        ],
        steps: [
            '鸡肉蔬菜剁碎或料理机打碎',
            '加燕麦鸡蛋盐姜末顺时针搅拌上劲',
            '搓成直径3cm丸子',
            '蒸锅大火蒸15分钟'
        ],
        benefits: '无麸质避免部分儿童肠道敏感；隐藏蔬菜解决挑食问题；蒸制保留营养；蛋白质帮助血清素合成稳定情绪。丸子形状方便孩子手抓进食。',
        avoid: '避免与含麸质面食同食；如对蛋过敏可不加蛋清只用蛋黄'
    },
    {
        id: 'r004',
        name: '益生菌酸奶水果杯',
        category: 'snack',
        suitableFor: ['gut', 'mood', 'skin'],
        difficulty: 1,
        cookTime: '5分钟',
        ageRange: '2-15岁',
        tags: ['益生菌', '无添加糖', '快手'],
        ingredients: [
            '无糖无添加椰子酸奶 100g（或自制无添加酸奶）',
            '草莓 30g',
            '猕猴桃 30g',
            '奇亚籽 5g',
            '无糖可可粉少许'
        ],
        steps: [
            '水果切小丁',
            '奇亚籽提前泡10分钟',
            '按酸奶-水果-奇亚籽-可可粉顺序分层装杯'
        ],
        benefits: '益生菌支持肠道菌群平衡（肠脑轴）；奇亚籽富含纤维和Omega-3；水果提供天然维生素C和抗氧化物。适合作为下午加餐。',
        avoid: '避免使用含添加糖的酸奶；如对酪蛋白敏感可用椰子酸奶替代'
    },
    {
        id: 'r005',
        name: '南瓜小米浓粥',
        category: 'dinner',
        suitableFor: ['gut', 'mood', 'behavior'],
        difficulty: 1,
        cookTime: '30分钟',
        ageRange: '1-10岁',
        tags: ['GFCF', '易消化', '温性'],
        ingredients: [
            '小米 50g',
            '南瓜 100g',
            '红枣 3颗（去核）',
            '水 600ml'
        ],
        steps: [
            '南瓜去皮切小块蒸软',
            '小米加水大火烧开转小火煮20分钟',
            '加入南瓜和红枣继续煮10分钟',
            '可压成泥或保留小颗粒'
        ],
        benefits: '小米是公认的无麸质谷物，色氨酸含量高有助睡眠；南瓜含β-胡萝卜素和果胶保护肠道黏膜；晚餐温热粥品有助安神。适合睡眠困难或挑食的孩子。',
        avoid: '避免与寒凉食物如冰淇淋同食；如胃酸过多可减少红枣'
    },
    {
        id: 'r006',
        name: '鸡蛋牛油果三明治（无麸质）',
        category: 'breakfast',
        suitableFor: ['focus', 'gut', 'skin'],
        difficulty: 1,
        cookTime: '10分钟',
        ageRange: '3-15岁',
        tags: ['GFCF', '优质脂肪', '高纤维'],
        ingredients: [
            '无麸质面包 2片',
            '牛油果 1/2个',
            '水煮蛋 1个',
            '柠檬汁少许',
            '海盐少许',
            '黑胡椒少许'
        ],
        steps: [
            '牛油果压成泥加柠檬汁盐拌匀',
            '水煮蛋切片',
            '面包抹牛油果泥铺蛋片',
            '撒少许黑胡椒'
        ],
        benefits: '牛油果富含单不饱和脂肪酸支持大脑；鸡蛋提供胆碱帮助记忆；无麸质面包避免肠道刺激。比普通三明治糖分低，饱腹感更强。',
        avoid: '避免与含麸质面包同食；对酪蛋白敏感可用豆腐替代鸡蛋'
    },
    {
        id: 'r007',
        name: '紫薯红薯蒸糕',
        category: 'snack',
        suitableFor: ['gut', 'focus'],
        difficulty: 2,
        cookTime: '40分钟',
        ageRange: '1-10岁',
        tags: ['GFCF', '天然色素', '无添加'],
        ingredients: [
            '紫薯 100g',
            '红薯 100g',
            '木薯淀粉 30g',
            '椰子油少许'
        ],
        steps: [
            '紫薯红薯蒸熟压成泥',
            '加木薯淀粉揉成团',
            '搓成小圆球或用模具压花',
            '蒸锅大火蒸10分钟',
            '出锅后刷一层椰子油增亮'
        ],
        benefits: '紫薯含丰富花青素抗氧化；红薯含β-胡萝卜素和膳食纤维；天然色彩鲜艳吸引孩子注意；无添加糖和色素；可作为零食替代含添加剂的饼干。',
        avoid: '避免与高糖食物同食；如对木薯过敏可换为玉米淀粉'
    },
    {
        id: 'r008',
        name: '豆腐蔬菜味噌汤',
        category: 'dinner',
        suitableFor: ['gut', 'mood', 'behavior'],
        difficulty: 1,
        cookTime: '15分钟',
        ageRange: '2-15岁',
        tags: ['GFCF', '益生菌', '暖胃'],
        ingredients: [
            '嫩豆腐 100g',
            '裙带菜 5g（干）',
            '无添加味噌酱 10g',
            '葱花少许',
            '水 400ml'
        ],
        steps: [
            '水烧开后关火',
            '味噌酱用少量水化开倒入汤中',
            '嫩豆腐切小块下锅',
            '裙带菜泡发后加入',
            '撒葱花（不滚煮避免破坏益生菌）'
        ],
        benefits: '味噌含益生菌支持肠道健康；豆腐易消化提供植物蛋白；裙带菜富含碘和褐藻糖胶；温热汤品晚餐食用有助睡眠。',
        avoid: '避免与海鲜高嘌呤同食；味噌含钠高血压儿童慎用'
    },
    {
        id: 'r009',
        name: '苹果肉桂燕麦松饼',
        category: 'breakfast',
        suitableFor: ['gut', 'mood', 'focus'],
        difficulty: 2,
        cookTime: '25分钟',
        ageRange: '3-12岁',
        tags: ['GFCF', '天然甜味', '周末早餐'],
        ingredients: [
            '无麸质燕麦粉 80g',
            '苹果 1/2个（切小丁）',
            '鸡蛋 2个',
            '无糖杏仁奶 80ml',
            '肉桂粉 3g',
            '泡打粉 3g（无麸质）',
            '椰子油 10ml'
        ],
        steps: [
            '燕麦粉加泡打粉肉桂粉混合',
            '鸡蛋加杏仁奶打散',
            '湿料倒入干料拌匀',
            '加入苹果丁',
            '小火热锅抹椰子油，倒入面糊每面煎2分钟'
        ],
        benefits: '苹果天然果糖和果胶；肉桂有研究显示可能有助于调节血糖和注意力；燕麦稳定能量释放。比传统松饼少糖少油。',
        avoid: '避免与蜂蜜或高糖浆同食；对蛋过敏可改用香蕉泥'
    },
    {
        id: 'r010',
        name: '藜麦牛肉丸蒸南瓜',
        category: 'dinner',
        suitableFor: ['behavior', 'focus', 'gut'],
        difficulty: 2,
        cookTime: '35分钟',
        ageRange: '3-15岁',
        tags: ['GFCF', '高铁高锌', '补血'],
        ingredients: [
            '瘦牛肉 100g',
            '藜麦 30g',
            '南瓜 150g',
            '洋葱少许',
            '姜末少许',
            '海盐少许'
        ],
        steps: [
            '藜麦煮10分钟沥干',
            '牛肉剁碎加藜麦洋葱姜盐拌匀',
            '搓成丸子',
            '南瓜切块铺盘底',
            '丸子放南瓜上大火蒸20分钟'
        ],
        benefits: '瘦牛肉富含铁和锌有助于神经递质合成；藜麦完全蛋白；南瓜纤维保护肠道；蒸制少油健康。适合贫铁或注意力不足的孩子。',
        avoid: '避免与高脂食物同食影响消化'
    },
    {
        id: 'r011',
        name: '香蕉花生酱能量球',
        category: 'snack',
        suitableFor: ['focus', 'mood'],
        difficulty: 1,
        cookTime: '15分钟',
        ageRange: '3-15岁',
        tags: ['GFCF', '快手', '无烤箱'],
        ingredients: [
            '熟香蕉 1根',
            '无添加花生酱 30g',
            '无麸质燕麦 50g',
            '可可粉 5g（无糖）',
            '椰丝少许'
        ],
        steps: [
            '香蕉压泥',
            '加花生酱燕麦可可粉拌匀',
            '搓成直径2cm小球',
            '滚椰丝',
            '冷藏10分钟定型'
        ],
        benefits: '花生酱含健康脂肪和蛋白质；香蕉钾和镁有助于肌肉放松；燕麦缓释能量。适合作为运动后或课间加餐。',
        avoid: '如对花生过敏改用葵花籽酱；选择无添加糖花生酱'
    },
    {
        id: 'r012',
        name: '菠菜奶酪焗蛋杯（无酪蛋白版）',
        category: 'breakfast',
        suitableFor: ['focus', 'gut', 'skin'],
        difficulty: 2,
        cookTime: '20分钟',
        ageRange: '3-15岁',
        tags: ['GFCF', '高钙', '挑食友好'],
        ingredients: [
            '鸡蛋 2个',
            '嫩菠菜 50g',
            '无添加营养酵母 10g',
            '椰奶 30ml',
            '海盐少许',
            '橄榄油少许'
        ],
        steps: [
            '菠菜焯水切碎',
            '鸡蛋打散加椰奶营养酵母盐',
            '拌入菠菜倒入烤杯',
            '180度烤15分钟'
        ],
        benefits: '菠菜叶酸和铁丰富；营养酵母提供B族维生素；无酪蛋白避免部分儿童敏感；蛋杯形式有趣吸引挑食孩子。',
        avoid: '如对蛋过敏可改用豆腐泥'
    }
];

/**
 * 风险食物黑名单（孤独症饮食研究提示）
 */
export const RISK_FOODS = [
    { name: '含麸质食物', risk: '部分孤独症儿童对麸质敏感，可能加重肠道和情绪问题', examples: ['普通面包', '面条', '馒头', '饼干'] },
    { name: '含酪蛋白乳制品', risk: '部分儿童对酪蛋白不耐受，可能与孤独症症状相关', examples: ['牛奶', '普通酸奶', '奶酪', '冰淇淋'] },
    { name: '人工色素', risk: '可能加重多动和注意力问题', examples: ['红色染料', '黄色染料', '蓝色饮料'] },
    { name: '高糖食物', risk: '血糖波动可能影响情绪和行为', examples: ['糖果', '含糖饮料', '蛋糕', '蜜饯'] },
    { name: '含汞高海鱼', risk: '汞对神经系统发育不利', examples: ['金枪鱼', '剑鱼', '鲨鱼', '方头鱼'] },
    { name: '含防腐剂零食', risk: '某些防腐剂可能影响行为和注意力', examples: ['薯片', '方便面', '火腿肠', '话梅'] }
];

/**
 * 根据用户数据推荐食谱的简单匹配函数
 * @param {Object} params
 * @param {Array<string>} params.topReactions - 用户高频反应标签
 * @param {Array<string>} params.topFoods - 用户高频摄入食物
 * @param {Object} params.dimensionStats - 各维度反应数 { mood, behavior, skin, gut }
 * @param {Array<string>} params.dietaryRestrictions - 饮食限制 GFCF等
 * @param {number} params.limit - 返回数量
 */
export function recommendRecipes(params = {}) {
    const { topReactions = [], topFoods = [], dimensionStats = {}, dietaryRestrictions = [], limit = 4 } = params;

    // 计算每个食谱的匹配分数
    const scored = RECIPES.map(r => {
        let score = 0;

        // 维度匹配（最相关维度+2分）
        Object.keys(dimensionStats).forEach(dim => {
            if (dimensionStats[dim] > 0 && r.suitableFor.includes(dim)) {
                score += 2;
            }
        });

        // 高频反应匹配（具体反应对应维度）
        topReactions.forEach(rx => {
            if (rx.includes('便') || rx.includes('腹') || rx.includes('泻') || rx.includes('便秘')) {
                if (r.suitableFor.includes('gut')) score += 1.5;
            }
            if (rx.includes('烦') || rx.includes('哭') || rx.includes('闹') || rx.includes('怒')) {
                if (r.suitableFor.includes('mood') || r.suitableFor.includes('behavior')) score += 1.5;
            }
            if (rx.includes('皮') || rx.includes('疹') || rx.includes('痒')) {
                if (r.suitableFor.includes('skin')) score += 1.5;
            }
            if (rx.includes('注') || rx.includes('专') || rx.includes('多动')) {
                if (r.suitableFor.includes('focus')) score += 1.5;
            }
        });

        // 食谱避免食物与用户高频食物冲突检测
        if (topFoods.length > 0) {
            const conflict = checkFoodConflict(r.avoid, topFoods);
            if (conflict) score -= 3;  // 冲突扣分
        }

        // 简单性偏好（难度低+1）
        if (r.difficulty <= 2) score += 0.5;

        return { ...r, score };
    });

    // 排序并返回前 limit 个
    return scored
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
}

function checkFoodConflict(avoid, userFoods) {
    if (!avoid) return false;
    for (const f of userFoods) {
        if (avoid.includes(f)) return true;
    }
    return false;
}

export default { RECIPES, RISK_FOODS, recommendRecipes };
