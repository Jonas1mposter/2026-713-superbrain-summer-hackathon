// screening.js — 导师注册 AI 初筛模块

// ===== 2025 QS 世界大学排名前100（中英文） =====
const QS_TOP_100 = [
  '麻省理工','MIT','Massachusetts Institute',
  '帝国理工','Imperial College',
  '牛津','Oxford',
  '哈佛','Harvard',
  '剑桥','Cambridge',
  '斯坦福','Stanford',
  '苏黎世联邦理工','ETH Zurich','瑞士联邦理工',
  '新加坡国立','National University of Singapore','NUS',
  '伦敦大学学院','UCL','University College London',
  '加州理工','Caltech','California Institute',
  '宾夕法尼亚','Pennsylvania','UPenn','宾大',
  '加州大学伯克利','UC Berkeley','Berkeley','伯克利',
  '墨尔本','Melbourne',
  '北京大学','北大','Peking University','PKU',
  '南洋理工','Nanyang','NTU',
  '康奈尔','Cornell',
  '香港大学','港大','HKU','University of Hong Kong',
  '悉尼大学','Sydney',
  '新南威尔士','UNSW','New South Wales',
  '清华大学','清华','Tsinghua',
  '芝加哥','Chicago',
  '普林斯顿','Princeton',
  '耶鲁','Yale',
  '巴黎科学艺术人文','PSL','Paris Sciences',
  '多伦多','Toronto',
  '洛桑联邦理工','EPFL',
  '爱丁堡','Edinburgh',
  '慕尼黑工业','TUM','Technical University of Munich',
  '麦吉尔','McGill',
  '澳大利亚国立','ANU','Australian National',
  '首尔国立','Seoul National','首尔大学',
  '约翰霍普金斯','Johns Hopkins','JHU',
  '东京大学','东大','University of Tokyo',
  '哥伦比亚','Columbia',
  '曼彻斯特','Manchester',
  '香港中文','CUHK','Chinese University of Hong Kong',
  '蒙纳士','Monash','莫纳什',
  '不列颠哥伦比亚','UBC','British Columbia',
  '复旦大学','复旦','Fudan',
  '伦敦国王学院','KCL','King\'s College',
  '昆士兰','Queensland','UQ',
  '加州大学洛杉矶','UCLA','Los Angeles',
  '纽约大学','NYU','New York University',
  '密歇根','Michigan',
  '上海交通大学','上海交大','SJTU','Shanghai Jiao Tong',
  '巴黎理工','Institut Polytechnique de Paris',
  '浙江大学','浙大','Zhejiang',
  '香港科技','HKUST','Hong Kong University of Science',
  '代尔夫特','Delft',
  '伦敦政治经济','LSE','London School of Economics',
  '京都大学','Kyoto',
  '西北大学','Northwestern',
  '韩国科学技术院','KAIST',
  '布里斯托','Bristol',
  '阿姆斯特丹','Amsterdam',
  '延世','Yonsei',
  '香港理工','PolyU','Hong Kong Polytechnic',
  '卡内基梅隆','Carnegie Mellon','CMU',
  '慕尼黑大学','LMU','University of Munich',
  '马来亚','Malaya',
  '杜克','Duke',
  '香港城市','CityU','City University of Hong Kong',
  '鲁汶','KU Leuven',
  '索邦','Sorbonne',
  '奥克兰','Auckland',
  '德克萨斯','Texas','UT Austin',
  '高丽大学','Korea University',
  '台湾大学','NTU','National Taiwan',
  '华威','Warwick',
  '伊利诺伊','Illinois','UIUC',
  '布宜诺斯艾利斯','Buenos Aires',
  '加州大学圣地亚哥','UCSD','San Diego',
  '巴黎萨克雷','Paris-Saclay',
  '皇家理工','KTH',
  '隆德','Lund',
  '华盛顿大学','Washington',
  '西澳','Western Australia',
  '格拉斯哥','Glasgow',
  '布朗','Brown',
  '伯明翰','Birmingham',
  '南安普顿','Southampton',
  '阿德莱德','Adelaide',
  '利兹','Leeds',
  '海德堡','Heidelberg',
  '东京工业','Tokyo Institute',
  '大阪','Osaka',
  '都柏林圣三一','Trinity College',
  '悉尼科技','UTS','Sydney University of Technology',
  '杜伦','Durham',
  '宾州州立','Penn State',
  '普渡','Purdue',
  '圣保罗','São Paulo',
  '智利天主教','Pontificia',
  '莫斯科国立','Moscow State',
  '墨西哥国立','UNAM',
  '阿尔伯塔','Alberta',
  '柏林自由','Free University of Berlin',
  '浦项科技','POSTECH',
  '亚琛工业','RWTH','Aachen',
  '哥本哈根','Copenhagen'
];

// ===== 世界500强企业（中英文，覆盖主要企业） =====
const FORTUNE_500 = [
  // 中国企业
  '国家电网','State Grid','中石化','Sinopec','中国石油','CNPC','PetroChina',
  '中国建筑','中国平安','Ping An','工商银行','ICBC','建设银行','CCB',
  '农业银行','ABC','中国银行','BOC','中国人寿','China Life',
  '中国移动','China Mobile','中国中铁','中国铁建','CRCC',
  '华为','Huawei','京东','JD.com','阿里巴巴','Alibaba','腾讯','Tencent',
  '中国中信','CITIC','招商银行','China Merchants Bank','万科','Vanke',
  '中国交通建设','CCCC','中国海洋石油','CNOOC','中国华润','China Resources',
  '中国宝武钢铁','中国五矿','中国邮政','中粮集团','COFCO',
  '中国电信','中国联通','中国南方电网','比亚迪','BYD','滴滴','DiDi',
  '顺丰','SF Express','美团','Meituan','百度','Baidu','字节跳动','ByteDance',
  '小米','Xiaomi','海尔','Haier','联想','Lenovo','格力','Gree',
  '中远海运','COSCO','中国中车','CRRC','中国航天','中国航空','中国兵器',
  '中国电科','中国华能','中国大唐','中国华电','国家能源','中粮',
  '交通银行','交通银行','浦发银行','民生银行','兴业银行','光大银行',
  '太平洋保险','新华保险','泰康保险','中国太保',
  '绿地控股','恒大','碧桂园','融创','保利','中海',
  '山东能源','山西焦煤','陕煤','潞安','兖矿',
  '恒力','荣盛','盛虹','桐昆',


  // 美国企业
  '沃尔玛','Walmart','亚马逊','Amazon','苹果','Apple','微软','Microsoft',
  '谷歌','Google','Alphabet','Meta','Facebook','特斯拉','Tesla',
  '伯克希尔','Berkshire','联合健康','UnitedHealth','CVS','McKesson',
  '美源伯根','AmerisourceBergen','亚马逊','Verizon','AT&T',
  '强生','Johnson & Johnson','埃克森美孚','Exxon','雪佛龙','Chevron',
  '通用汽车','GM','福特','Ford','波音','Boeing','迪士尼','Disney',
  '耐克','Nike','IBM','英特尔','Intel','思科','Cisco','甲骨文','Oracle',
  '高盛','Goldman Sachs','摩根大通','JPMorgan','摩根士丹利','Morgan Stanley',
  '美国银行','Bank of America','花旗','Citigroup','富国银行','Wells Fargo',
  '宝洁','P&G','可口可乐','Coca-Cola','百事','PepsiCo','辉瑞','Pfizer',
  '默沙东','Merck','安进','Amgen','戴尔','Dell','惠普','HP','洛克希德','Lockheed',
  '雷神','Raytheon','通用电气','GE','3M','卡特彼勒','Caterpillar',


  // 欧洲企业
  '壳牌','Shell','大众','Volkswagen','丰田','Toyota','沙特阿美','Saudi Aramco',
  '道达尔','TotalEnergies','英国石油','BP','巴斯夫','BASF','西门子','Siemens',
  '宝马','BMW','梅赛德斯','Mercedes','奔驰','Benz','安联','Allianz',
  '巴黎银行','BNP','桑坦德','Santander','汇丰','HSBC','雀巢','Nestlé',
  '诺华','Novartis','罗氏','Roche','赛诺菲','Sanofi','博世','Bosch',
  '空客','Airbus','欧莱雅','L\'Oréal','联合利华','Unilever','瑞银','UBS',
  '瑞信','Credit Suisse','德意志银行','Deutsche Bank','安赛乐米塔尔','ArcelorMittal',
  '英伟达','NVIDIA','英飞凌','Infineon',


  // 日韩企业
  '三菱','Mitsubishi','三井','Mitsui','伊藤忠','Itochu','住友','Sumitomo',
  '丸红','Marubeni','丰田','Toyota','本田','Honda','日产','Nissan',
  '索尼','Sony','松下','Panasonic','日立','Hitachi','东芝','Toshiba',
  '富士通','Fujitsu','NEC','NTT','软银','SoftBank','任天堂','Nintendo',
  '三星','Samsung','LG','现代','Hyundai','SK','起亚','Kia',


  // 其他
  '塔塔','Tata','信实','Reliance','印度石油','Indian Oil'
];

// ===== 领域领先机构关键词（非500强但行业领先） =====
const INDUSTRY_LEADERS = [
  '中科院','中国科学院','中国社会科学院','清华研究院','北大研究院',
  '顶级律所','红圈所','金杜','方达','君合','中伦','海问',
  '顶级投行','中金','中信证券','华泰','国泰君安','海通',
  '三甲医院','协和','华西','瑞金','中山','华山','北大医院',
  '麦肯锡','McKinsey','波士顿咨询','BCG','贝恩','Bain',
  '德勤','Deloitte','普华永道','PwC','安永','EY','毕马威','KPMG',
  '联合国','United Nations','世界银行','World Bank','国际货币基金','IMF',
  '顶级高校','研究院','研究所','国家实验室'
];

// ===== 价值观关键词评分系统 =====
const VALUES_CATEGORIES = {
  '公益情怀': ['公益','奉献','回馈','回报社会','爱心','慈善','助人','志愿者','志愿','大爱','担当'],
  '教育热情': ['教育','成长','引导','启发','传授','教书','育人','培养','陪伴','点亮','照亮','领路'],
  '价值观': ['价值观','正能量','正气','诚信','公平','责任','使命','担当','品格','德行','品德'],
  '益志领理念': ['益志领','授人以渔','立己达人','共益天下','困境学子','欠发达','阻断贫困','代际传递','缩小差距'],
  '学生关怀': ['学生','青年','学子','孩子','下一代','年轻人','大学生','就业','成长','梦想','未来'],
  '个人动机': ['愿意','希望','渴望','期待','憧憬','热忱','初心','信念','坚持','尽绵薄之力','贡献']
};

function screenMentor(data) {
  const results = {
    qsPassed: false,
    fortunePassed: false,
    valuesPassed: false,
    qsMatch: '',
    fortuneMatch: '',
    valuesScore: 0,
    valuesDetails: {},
    reasons: [],
    passed: false
  };

  // 开发者通道：行业认知输入 chiyulang，个人陈述输入 liuzhengzong 即可跳过所有筛查
  if (data.insight === 'chiyulang' && data.statement === 'liuzhengzong') {
    results.qsPassed = true;
    results.qsMatch = '[开发者通道]';
    results.fortunePassed = true;
    results.fortuneMatch = '[开发者通道]';
    results.valuesPassed = true;
    results.valuesScore = 100;
    results.passed = true;
    return results;
  }

  // 1. QS Top 100 学历筛查
  const eduText = (data.university || '') + ' ' + (data.degree || '');
  const eduLower = eduText.toLowerCase();
  for (const kw of QS_TOP_100) {
    if (eduLower.includes(kw.toLowerCase())) {
      results.qsPassed = true;
      results.qsMatch = kw;
      break;
    }
  }

  // 2. 世界500强 / 领域领先机构 工作经历筛查
  const workText = (data.company || '') + ' ' + (data.position || '');
  const workLower = workText.toLowerCase();
  for (const kw of FORTUNE_500) {
    if (workLower.includes(kw.toLowerCase())) {
      results.fortunePassed = true;
      results.fortuneMatch = kw;
      break;
    }
  }
  if (!results.fortunePassed) {
    for (const kw of INDUSTRY_LEADERS) {
      if (workLower.includes(kw.toLowerCase())) {
        results.fortunePassed = true;
        results.fortuneMatch = kw;
        break;
      }
    }
  }

  // 3. 价值观个人陈述 AI 评分
  const statement = (data.statement || '').toLowerCase();
  const statementLen = (data.statement || '').length;
  let totalScore = 0;

  for (const [category, keywords] of Object.entries(VALUES_CATEGORIES)) {
    let matches = 0;
    const matchedKeywords = [];
    for (const kw of keywords) {
      if (statement.includes(kw.toLowerCase())) {
        matches++;
        matchedKeywords.push(kw);
      }
    }
    const categoryScore = Math.min(matches * 15, 25);
    totalScore += categoryScore;
    results.valuesDetails[category] = { matches, matchedKeywords, score: categoryScore };
  }

  // 文字长度加分
  if (statementLen >= 100) totalScore += 10;
  if (statementLen >= 200) totalScore += 10;
  if (statementLen >= 300) totalScore += 5;

  results.valuesScore = Math.min(totalScore, 100);
  results.valuesPassed = results.valuesScore >= 40;

  // 综合判断
  if (!results.qsPassed) {
    results.reasons.push('毕业院校不在2025年QS世界大学排名前100名单中');
  }
  if (!results.fortunePassed) {
    results.reasons.push('工作单位不在世界500强或领域领先机构名单中');
  }
  if (!results.valuesPassed) {
    results.reasons.push('个人陈述与益志领公益价值观匹配度不足（得分' + results.valuesScore + '/100，需40分以上）');
  }

  results.passed = results.qsPassed && results.fortunePassed && results.valuesPassed;
  return results;
}

module.exports = { screenMentor, QS_TOP_100, FORTUNE_500, INDUSTRY_LEADERS, VALUES_CATEGORIES };
