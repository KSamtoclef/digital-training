// Library links are returned only by the signed-in learning endpoint.
export const SKILLSPARK_BUYER_GROUPS = [
  {
    "group": "Create and design",
    "courses": [
      {
        "title": "Smartphone Ebook Creation",
        "url": "https://drive.google.com/drive/folders/1fRyOBKai5g_z-KKyCMHUUBFIJ3fVWeH7"
      },
      {
        "title": "AI Art and Animation",
        "url": "https://drive.google.com/drive/folders/1-Ds0OK8vI_md67yJhB3wOXQ-nFmXywih"
      },
      {
        "title": "Graphic Design",
        "url": "https://drive.google.com/drive/folders/1lZGtW_JNy5GywEIa7oSNH34zRtPVH0DF"
      },
      {
        "title": "Create an Online Course With Your Phone",
        "url": "https://drive.google.com/drive/folders/1QLq5liqvVd5m9NXH-XB69DmRE4wsjPel"
      }
    ]
  },
  {
    "group": "Market and sell",
    "courses": [
      {
        "title": "Digital Marketing 101",
        "url": "https://drive.google.com/drive/folders/1kS9231FAjh9SdtqGML9DjXfdejIW70aA"
      },
      {
        "title": "Information Marketing Mastery",
        "url": "https://drive.google.com/drive/folders/1BHNDjpGPWyuCxVFIZ86ilc8e4CnsNOUe"
      },
      {
        "title": "WhatsApp Marketing",
        "url": "https://drive.google.com/drive/folders/1KpwdVw2v9CbnFl4yjGixEerq9vw4dGjF"
      },
      {
        "title": "Email Marketing and WhatsApp Automation",
        "url": "https://drive.google.com/drive/folders/16ynLMnp0PE37EYvcdnXYVEE5J4kcZKnA"
      }
    ]
  },
  {
    "group": "Publish and build",
    "courses": [
      {
        "title": "Amazon KDP 101",
        "url": "https://drive.google.com/drive/folders/1-aD9C9f95StVOQloOaUsoWKBF5LS0Ymq"
      },
      {
        "title": "Amazon Book Publishing",
        "url": "https://drive.google.com/drive/folders/1P4CpPo817zIjwQh_deGBlLNujtFr_f-S"
      },
      {
        "title": "Mobile App Creation",
        "url": "https://drive.google.com/drive/folders/1P2zbf3MMMpH0PBbtMsvDkAPpKmxPxLHf"
      }
    ]
  },
  {
    "group": "Other business skills",
    "courses": [
      {
        "title": "Data Reselling in Nigeria",
        "url": "https://drive.google.com/drive/folders/1TXV0qkAnsjeQ9CoM8nepeEBxbP12dLk7"
      },
      {
        "title": "CAC Business Registration",
        "url": "https://drive.google.com/drive/folders/1ScEA4gxH4ZNkne9ytOGdSMy6ueg0ZhbJ"
      },
      {
        "title": "PLR Mastery",
        "url": "https://drive.google.com/drive/folders/1tfcFBXOf2MBT-NLs2JeO0UTRTMrP9ZA6"
      }
    ]
  }
];
export function isSkillSparkOrder(order, reference) {
  return order?.slug === 'ai-digital-marketing-guide' &&
    [200000,250000].includes(Number(order.amount_kobo)) && order.currency === 'NGN' &&
    /^dtg-c1e3[a-f0-9]{26}$/.test(reference || '');
}
